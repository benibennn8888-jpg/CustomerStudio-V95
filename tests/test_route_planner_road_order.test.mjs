'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require=createRequire(import.meta.url);
const {routeCost,optimizeRouteOrder}=require('../v95-route-planner-road-order.js');

test('road-distance optimization removes a costly zig-zag in the visit order',()=>{
  const matrix=[
    [0,2,6,6],
    [2,0,10,4],
    [6,10,0,8],
    [6,4,4,0]
  ];
  const result=optimizeRouteOrder(matrix,[0,1,2,3]);
  assert.deepEqual(result.order,[0,1,3,2]);
  assert.equal(result.beforeDistance,26);
  assert.equal(result.distance,16);
  assert.ok(result.improvement>0.38);
});

test('optimized route always starts at depot and keeps every customer exactly once',()=>{
  const matrix=[
    [0,3,8,7,4],
    [3,0,5,9,6],
    [8,5,0,2,4],
    [7,9,2,0,3],
    [4,6,4,3,0]
  ];
  const result=optimizeRouteOrder(matrix,[0,3,2,1,4]);
  assert.equal(result.order[0],0);
  assert.equal(result.order.length,5);
  assert.deepEqual([...result.order].sort((a,b)=>a-b),[0,1,2,3,4]);
  assert.ok(result.distance<=result.beforeDistance);
});

test('road-distance optimizer handles asymmetric one-way road costs',()=>{
  const matrix=[
    [0,1,30,30],
    [5,0,20,2],
    [7,30,0,2],
    [30,3,8,0]
  ];
  const result=optimizeRouteOrder(matrix,[0,1,2,3]);
  assert.ok(Number.isFinite(routeCost(matrix,result.order)));
  assert.ok(result.distance<=result.beforeDistance);
});

test('invalid initial order is replaced with a valid depot-first sequence',()=>{
  const matrix=[
    [0,3,7],
    [3,0,2],
    [7,2,0]
  ];
  const result=optimizeRouteOrder(matrix,[1,1,9]);
  assert.equal(result.order[0],0);
  assert.deepEqual([...result.order].sort((a,b)=>a-b),[0,1,2]);
});

test('single-depot route needs no extra stops',()=>{
  const result=optimizeRouteOrder([[0]],[0]);
  assert.deepEqual(result.order,[0]);
  assert.equal(result.distance,0);
});


test('fixed first stop is always the customer with the shortest road distance from depot',()=>{
  const matrix=[
    [0,5,4,1],
    [5,0,1,10],
    [4,1,0,10],
    [1,10,10,0]
  ];
  const result=optimizeRouteOrder(matrix,[0,1,2,3],{fixedFirstStop:true});
  assert.equal(result.order[0],0);
  assert.equal(result.order[1],3);
  assert.equal(result.firstStopIndex,3);
  assert.equal(result.firstStopDistance,1);
  assert.deepEqual([...result.order].sort((a,b)=>a-b),[0,1,2,3]);
});

test('2-opt and relocation improve later stops without moving the fixed first customer',()=>{
  const matrix=[
    [0,1,8,9,7],
    [1,0,5,9,7],
    [8,5,0,1,3],
    [9,9,1,0,2],
    [7,7,3,2,0]
  ];
  const result=optimizeRouteOrder(matrix,[0,2,3,4,1],{fixedFirstStop:true});
  assert.equal(result.order[1],1);
  assert.equal(result.order[0],0);
  assert.ok(result.distance<=result.beforeDistance);
});

test('fixed first stop is selected by directed road distance, not symmetric assumption',()=>{
  const matrix=[
    [0,20,7,12],
    [25,0,2,3],
    [9,2,0,2],
    [10,3,2,0]
  ];
  const result=optimizeRouteOrder(matrix,[0,1,2,3],{fixedFirstStop:true});
  assert.equal(result.order[1],2);
  assert.equal(result.firstStopDistance,7);
});

test('fixed first stop fails clearly when no customer is reachable from depot',()=>{
  const matrix=[
    [0,Infinity,Infinity],
    [4,0,2],
    [3,2,0]
  ];
  assert.throws(()=>optimizeRouteOrder(matrix,[0,1,2],{fixedFirstStop:true}),/kunjungan pertama/);
});


test('small daily route uses exact global road-distance optimization with the first stop fixed',()=>{
  const matrix=[
    [0,1,15,2,20],
    [1,0,1,3,4],
    [15,1,0,1,10],
    [2,3,1,0,1],
    [20,4,10,1,0]
  ];
  const result=optimizeRouteOrder(matrix,[0,1,3,4,2],{fixedFirstStop:true});
  assert.equal(result.order[0],0);
  assert.equal(result.order[1],1);
  assert.equal(result.optimizationMethod,'exact-road-distance');

  // Verify the solver result against every possible ordering of the remaining stops.
  const rest=[2,3,4];
  let bruteBest=Infinity;
  const visit=(prefix,left)=>{
    if(!left.length){
      bruteBest=Math.min(bruteBest,routeCost(matrix,[0,1,...prefix]));
      return;
    }
    for(let i=0;i<left.length;i++)visit([...prefix,left[i]],[...left.slice(0,i),...left.slice(i+1)]);
  };
  visit([],rest);
  assert.equal(result.distance,bruteBest);
});

test('exact solver falls back to heuristic only above the configured customer limit',()=>{
  const size=19,matrix=Array.from({length:size},(_,i)=>
    Array.from({length:size},(_,j)=>i===j?0:1+Math.abs(i-j)));
  const result=optimizeRouteOrder(matrix,Array.from({length:size},(_,i)=>i),{fixedFirstStop:true});
  assert.equal(result.optimizationMethod,'heuristic-road-distance');
  assert.equal(result.order[1],1);
});


test('second visit is locked to the nearest road-distance customer from the first stop',()=>{
  const matrix=[
    [0,1,4,6],
    [5,0,10,2],
    [4,10,0,1],
    [6,2,1,0]
  ];
  const result=optimizeRouteOrder(matrix,[0,1,2,3],{
    fixedFirstStop:true,
    fixedNearestNext:true
  });
  assert.equal(result.order[0],0);
  assert.equal(result.order[1],1);
  assert.equal(result.order[2],3);
  assert.equal(result.firstStopIndex,1);
  assert.equal(result.nextStopIndex,3);
  assert.equal(result.nextStopDistance,2);
  assert.equal(result.optimizationMethod,'exact-road-distance-fixed-next');
});

test('global optimization after the locked first two customer visits remains exact',()=>{
  const matrix=[
    [0,1,40,30,20],
    [2,0,8,3,4],
    [35,8,0,1,2],
    [30,3,1,0,1],
    [20,4,2,1,0]
  ];
  const result=optimizeRouteOrder(matrix,[0,1,2,3,4],{
    fixedFirstStop:true,
    fixedNearestNext:true
  });
  const prefix=[0,1,3];
  assert.deepEqual(result.order.slice(0,3),prefix);
  let bruteBest=Infinity;
  const visit=(path,left)=>{
    if(!left.length){
      bruteBest=Math.min(bruteBest,routeCost(matrix,[...prefix,...path]));
      return;
    }
    for(let i=0;i<left.length;i++){
      visit([...path,left[i]],[...left.slice(0,i),...left.slice(i+1)]);
    }
  };
  visit([],[2,4]);
  assert.equal(result.distance,bruteBest);
});

test('nearest next stop is computed using directed road distance from the fixed first stop',()=>{
  const matrix=[
    [0,1,8,10],
    [4,0,9,2],
    [5,2,0,1],
    [3,4,8,0]
  ];
  const result=optimizeRouteOrder(matrix,[0,1,2,3],{
    fixedFirstStop:true,
    fixedNearestNext:true
  });
  assert.equal(result.order[1],1);
  assert.equal(result.order[2],3);
  assert.equal(result.nextStopDistance,2);
});
