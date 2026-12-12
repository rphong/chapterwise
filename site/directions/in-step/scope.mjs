// This sketch's captures must leave the other directions and shared gallery alone.
import fs from 'node:fs';
import {resolve} from 'node:path';
import {syncBuiltinESMExports} from 'node:module';
const gallery=resolve('site/directions/index.html');
const write=fs.writeFileSync;
fs.writeFileSync=function(path,...args){
  if(typeof path==='string'&&resolve(path)===gallery)return;
  return write.call(this,path,...args);
};
syncBuiltinESMExports();
