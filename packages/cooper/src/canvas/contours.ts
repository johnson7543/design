// One scratch arena is shared by live playback, the filmstrip and exports.
// Edge keys are twice the top-left sample index, plus one for a vertical edge.
const stride = 226, samples = stride*stride, capacity = samples*2;
export const span = 6.82, origin = 1.62;
const left = -span/2, top = left-origin;

export type Ring = (x: Float32Array, y: Float32Array, count: number) => void;

export class Contours {
  private grids = Array.from({ length: 10 }, () => new Float32Array(samples));
  private bounds = new Int32Array(this.grids.length*4);
  private next = new Int32Array(capacity).fill(-1);
  private other = new Int32Array(capacity);
  private used = new Int32Array(capacity);
  private x = new Float32Array(capacity);
  private y = new Float32Array(capacity);
  private tmp = new Float32Array(capacity);
  private count = 0;
  private divisions = 0;
  step = 0;

  reset(pixels: number) {
    this.divisions = Math.min(stride-2, Math.max(78, Math.ceil(.48*pixels)));
    this.step = span/this.divisions;
    for (let i=0; i<this.grids.length; i++) {
      this.grids[i].fill(1, 0, (this.divisions+1)*stride);
      this.bounds[i*4] = this.bounds[i*4+1] = this.divisions;
      this.bounds[i*4+2] = this.bounds[i*4+3] = 0;
    }
  }

  // Evaluate the distance to each projected ellipsoid only near its support.
  // Dividing by the gradient length makes the smooth union width independent of orientation.
  stamp(part: number, cx: number, cy: number, rx: number, ry: number, a: number, b: number, c: number, blend: number) {
    const step = this.step, margin = .26 + step;
    const l = Math.max(1, Math.floor((cx-rx-margin-left)/step));
    const r = Math.min(this.divisions-1, Math.ceil((cx+rx+margin-left)/step));
    const t = Math.max(1, Math.floor((cy-ry-margin-top)/step));
    const bottom = Math.min(this.divisions-1, Math.ceil((cy+ry+margin-top)/step));
    const area = this.bounds, k = part*4;
    area[k] = Math.min(area[k], l); area[k+1] = Math.min(area[k+1], t);
    area[k+2] = Math.max(area[k+2], r); area[k+3] = Math.max(area[k+3], bottom);
    const grid = this.grids[part];
    for (let row=t; row<=bottom; row++) {
      const dy = top+row*step-cy;
      const start = row*stride;
      let dx = left+l*step-cx;
      for (let col=l; col<=r; col++, dx+=step) {
        const gx = a*dx+b*dy, gy = b*dx+c*dy, q = gx*dx+gy*dy;
        const d = (q-Math.sqrt(Math.max(0, q)))/Math.sqrt(gx*gx+gy*gy+1e-12);
        const i = start+col;
        grid[i] = union(grid[i], q < 1e-7 ? -Math.min(rx,ry) : d, blend);
      }
    }
  }

  merge(part: number, radius: number) {
    const dst = this.grids[0], src = this.grids[part], area = this.bounds, k = part*4;
    for (let j=0; j<4; j++) area[j] = j<2 ? Math.min(area[j],area[k+j]) : Math.max(area[j],area[k+j]);
    for (let row=area[k+1]; row<=area[k+3]; row++) {
      for (let i=row*stride+area[k], end=row*stride+area[k+2]; i<=end; i++) dst[i] = union(dst[i], src[i], radius);
    }
  }

  private connect(u: number, v: number) {
    if (this.next[u] === -1) {
      this.next[u] = v;
      this.used[this.count++] = u;
    } else this.other[u] = v;
    if (this.next[v] === -1) {
      this.next[v] = u;
      this.used[this.count++] = v;
    } else this.other[v] = u;
  }

  // Marching squares. For saddle cells the center sign selects which arcs connect.
  trace(part: number, ring: Ring) {
    const field = this.grids[part], area = this.bounds, k = part*4;
    this.count = 0;
    for (let j=area[k+1]-1; j<=area[k+3]; j++) {
      for (let i=j*stride+area[k]-1, end=j*stride+area[k+2]; i<=end; i++) {
        const a = field[i], b = field[i+1], c = field[i+stride+1], d = field[i+stride];
        const key = +(a<0) + 2*+(b<0) + 4*+(c<0) + 8*+(d<0);
        if (!key || key === 15) continue;
        const n = i*2, w = n+1, e = n+3, s = n+2*stride;
        switch (key) {
          case 1: case 14: this.connect(w,n); break;
          case 2: case 13: this.connect(n,e); break;
          case 3: case 12: this.connect(w,e); break;
          case 4: case 11: this.connect(e,s); break;
          case 6: case 9: this.connect(n,s); break;
          case 7: case 8: this.connect(s,w); break;
          default:
            if ((a+b+c+d < 0) === (a < 0)) { this.connect(n,e); this.connect(s,w); }
            else { this.connect(w,n); this.connect(e,s); }
        }
      }
    }
    for (let k=0; k<this.count; k++) {
      let edge = this.used[k], last = -1, n = 0;
      while (this.next[edge] !== -1) {
        const vertical = edge&1, i = edge>>1;
        const t = field[i]/(field[i]-field[i+(vertical ? stride : 1)]);
        this.x[n] = left+(i%stride+(vertical ? 0 : t))*this.step;
        this.y[n] = top+(Math.floor(i/stride)+(vertical ? t : 0))*this.step;
        n++;
        const next = this.next[edge] === last ? this.other[edge] : this.next[edge];
        this.next[edge] = -1;
        last = edge;
        edge = next;
      }
      if (n < 5) continue;
      for (let pass=0; pass<2; pass++) {
        this.smooth(this.x, n);
        this.smooth(this.y, n);
      }
      ring(this.x, this.y, n);
    }
  }

  private smooth(points: Float32Array, n: number) {
    for (let i=0; i<n; i++) {
      this.tmp[i] = .5*points[i] + .25*(points[i ? i-1 : n-1]+points[i+1 === n ? 0 : i+1]);
    }
    for (let i=0; i<n; i++) points[i] = this.tmp[i];
  }
}

function union(a: number, b: number, radius: number) {
  const overlap = Math.max(0, radius-Math.abs(a-b));
  return Math.min(a,b) - .25*overlap*overlap/radius;
}
