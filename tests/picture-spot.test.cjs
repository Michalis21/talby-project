'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const picture=require('../src/core/picture-spot.cjs'),{chooseModels}=require('../src/core/free-cloud.cjs');
test('word boxes are painted over and nothing else',()=>{
  const bitmap=Buffer.alloc(10*10*4,255);picture.mask(bitmap,{width:10,height:10},[{x:4,y:4,width:2,height:2}],0);
  assert.equal(bitmap[(4*10+4)*4],128);assert.equal(bitmap[(3*10+4)*4],255);assert.equal(bitmap[(4*10+6)*4],255);
});
test('only a clear spot inside the window is accepted',()=>{
  const bounds={x:100,y:200,width:400,height:300};
  assert.deepEqual(picture.spot('{"found":true,"x":500,"y":1000,"label":"blue \\"brush\\""}',bounds),{x:300,y:500,label:'blue  brush',bounds:{x:282,y:482,width:36,height:36}});
  for(const bad of ['{"found":false,"x":1,"y":1,"label":""}','{"found":true,"x":1001,"y":1,"label":""}','nonsense'])assert.equal(picture.spot(bad,bounds),null);
});
test('a picture goes only to a model that can see one',()=>{
  const model=(id,input)=>({id:id+':free',architecture:{input_modalities:input,output_modalities:['text']},context_length:64000,pricing:{prompt:'0',completion:'0'},supported_parameters:['structured_outputs']});
  const list=[model('a/reads',['text']),model('a/sees',['text','image'])];
  assert.deepEqual(chooseModels(list,{actions:true,pictures:true}).map(m=>m.id),['a/sees:free']);
  assert.equal(chooseModels(list,{actions:true}).length,2);
});
