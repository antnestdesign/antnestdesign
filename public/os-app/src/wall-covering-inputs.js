export const WALL_COVERING_UNSELECTED='42cd9c58-5929-5b54-9646-000000000000';
export const WALL_COVERING_DIMENSIONS=[
  {key:'length',label:'가로길이',unit:'mm'},
  {key:'height',label:'세로높이',unit:'mm'},
];

export function wallCoveringArea(length,height){
  if(!(Number.isFinite(length)&&Number.isFinite(height)&&length>0&&height>0))return 0;
  return Number((length*height/1000000).toFixed(6));
}
