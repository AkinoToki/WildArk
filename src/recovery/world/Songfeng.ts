import type { Furnishing, StudioHouse } from '../sim/studio';

// Keep the original equipment indices and water ports. A fresh trial owns its
// fittings and pays the same lighting loads as a player-built house.
export function furnishSongfeng(home:StudioHouse) {
  const pieces:Furnishing[] = [
    {kind:'cabinet',x:-2.75,z:-1.25,turn:1,level:0,surface:[
      {kind:'fern',u:-9,v:0,turn:0}, {kind:'books',u:0,v:0,turn:0},
      {kind:'lantern',u:9,v:0,turn:0,beam:{tone:0,power:2,range:3}}]},
    {kind:'stove',x:-.75,z:-.5,turn:0,level:0,on:false},
    {kind:'plant',x:-2.75,z:1.75,turn:1,level:0},
    {kind:'rug',x:-.75,z:0,turn:0,level:0},
    {kind:'bed',x:1,z:1.5,turn:3,level:1},
    {kind:'lamp',x:1.5,z:-.5,turn:0,level:1,beam:{tone:0,power:3,range:3}},
    {kind:'plant',x:2.75,z:1.75,turn:0,level:1},
    {kind:'rug',x:.5,z:.25,turn:0,level:1},
    {kind:'table',x:-.75,z:1.5,turn:1,level:1,surface:[
      {kind:'cup',u:-1,v:2,turn:0}, {kind:'books',u:-9,v:-2,turn:0},
      {kind:'fern',u:8,v:1,turn:0}]},
  ];
  home.items.push(...pieces);
  home.design.roomStyles=[{level:0,room:0,purpose:'kitchen'},{level:1,room:0,purpose:'sleep'}];
}
