export const directions = ['Down', 'Down right', 'Right', 'Up right', 'Up', 'Up left', 'Left', 'Down left'];
export const displayName = (name: string) => name.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^./, c => c.toUpperCase());
