/* Road-distance route ordering for CustomerStudio Route Planner.
   Uses OSRM Table road distances (not straight-line coordinates) to refine the
   initial OSRM trip order and reduce unnecessary reversals/backtracking. */
(function(root,factory){
  const api=factory();
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
  if(root)root.CDS_V95_ROUTE_ORDER=api;
})(typeof window!=='undefined'?window:globalThis,function(){
  'use strict';

  function validMatrix(matrix){
    return Array.isArray(matrix)&&matrix.length>0&&matrix.every(row=>
      Array.isArray(row)&&row.length===matrix.length);
  }
  function edge(matrix,a,b){
    const value=matrix?.[a]?.[b];
    return Number.isFinite(value)&&value>=0?value:Infinity;
  }
  function routeCost(matrix,order){
    if(!validMatrix(matrix)||!Array.isArray(order)||!order.length)return Infinity;
    let total=0;
    for(let i=0;i<order.length-1;i++){
      const d=edge(matrix,order[i],order[i+1]);
      if(!Number.isFinite(d))return Infinity;
      total+=d;
    }
    if(order.length>1){
      const back=edge(matrix,order[order.length-1],order[0]);
      if(!Number.isFinite(back))return Infinity;
      total+=back;
    }
    return total;
  }
  function isPermutation(order,size){
    if(!Array.isArray(order)||order.length!==size||order[0]!==0)return false;
    const seen=new Set(order);
    return seen.size===size&&order.every(x=>Number.isInteger(x)&&x>=0&&x<size);
  }
  function nearestNeighbor(matrix){
    const size=matrix.length,order=[0],remaining=new Set();
    for(let i=1;i<size;i++)remaining.add(i);
    while(remaining.size){
      const current=order[order.length-1];
      let selected=-1,best=Infinity;
      for(const candidate of remaining){
        const d=edge(matrix,current,candidate);
        if(d<best||(d===best&&candidate<selected)){best=d;selected=candidate;}
      }
      if(selected<0||!Number.isFinite(best))selected=Math.min(...remaining);
      order.push(selected);remaining.delete(selected);
    }
    return order;
  }
  function farthestInsertion(matrix){
    const size=matrix.length;
    if(size<=2)return Array.from({length:size},(_,i)=>i);
    let farthest=1,best=-Infinity;
    for(let i=1;i<size;i++){
      const d=edge(matrix,0,i);
      if(Number.isFinite(d)&&d>best){best=d;farthest=i;}
    }
    const order=[0,farthest],remaining=new Set();
    for(let i=1;i<size;i++)if(i!==farthest)remaining.add(i);
    while(remaining.size){
      let selected=-1,selectedSpread=-Infinity;
      for(const node of remaining){
        let nearest=Infinity;
        for(const placed of order){
          nearest=Math.min(nearest,edge(matrix,node,placed),edge(matrix,placed,node));
        }
        if(nearest>selectedSpread||(nearest===selectedSpread&&node<selected)){
          selectedSpread=nearest;selected=node;
        }
      }
      let bestOrder=null,bestCost=Infinity;
      for(let pos=1;pos<=order.length;pos++){
        const candidate=[...order.slice(0,pos),selected,...order.slice(pos)];
        const cost=routeCost(matrix,candidate);
        if(cost<bestCost){bestCost=cost;bestOrder=candidate;}
      }
      if(!bestOrder)return nearestNeighbor(matrix);
      order.splice(0,order.length,...bestOrder);
      remaining.delete(selected);
    }
    return order;
  }
  function improveTwoOpt(matrix,seed,maxPasses=16){
    let order=[...seed],currentCost=routeCost(matrix,order);
    for(let pass=0;pass<maxPasses;pass++){
      let bestOrder=order,bestCost=currentCost;
      for(let i=1;i<order.length-1;i++){
        for(let j=i+1;j<order.length;j++){
          const candidate=[
            ...order.slice(0,i),
            ...order.slice(i,j+1).reverse(),
            ...order.slice(j+1)
          ];
          const cost=routeCost(matrix,candidate);
          if(cost+0.01<bestCost){bestCost=cost;bestOrder=candidate;}
        }
      }
      if(bestOrder===order)break;
      order=bestOrder;currentCost=bestCost;
    }
    return {order,cost:currentCost};
  }
  function improveRelocations(matrix,seed,maxPasses=4){
    let order=[...seed],currentCost=routeCost(matrix,order);
    for(let pass=0;pass<maxPasses;pass++){
      let bestOrder=order,bestCost=currentCost;
      for(let from=1;from<order.length;from++){
        const node=order[from],without=order.slice();
        without.splice(from,1);
        for(let to=1;to<=without.length;to++){
          if(to===from)continue;
          const candidate=[...without.slice(0,to),node,...without.slice(to)];
          const cost=routeCost(matrix,candidate);
          if(cost+0.01<bestCost){bestCost=cost;bestOrder=candidate;}
        }
      }
      if(bestOrder===order)break;
      order=bestOrder;currentCost=bestCost;
    }
    return {order,cost:currentCost};
  }
  function optimizeRouteOrder(matrix,initialOrder){
    if(!validMatrix(matrix))throw new TypeError('Matriks jarak jalan OSRM tidak valid.');
    const size=matrix.length;
    if(size===1)return {order:[0],beforeDistance:0,distance:0,improvement:0};
    const seed=isPermutation(initialOrder,size)?[...initialOrder]:nearestNeighbor(matrix);
    const candidates=[seed,nearestNeighbor(matrix),farthestInsertion(matrix)];
    let best={order:seed,cost:routeCost(matrix,seed)};
    for(const candidate of candidates){
      let refined=improveTwoOpt(matrix,candidate);
      refined=improveRelocations(matrix,refined.order);
      if(refined.cost<best.cost)best=refined;
    }
    if(!Number.isFinite(best.cost)){
      throw new Error('Tidak semua customer terhubung pada matriks jarak jalan OSRM.');
    }
    const beforeDistance=routeCost(matrix,seed);
    return {
      order:best.order,
      beforeDistance:Number.isFinite(beforeDistance)?beforeDistance:null,
      distance:best.cost,
      improvement:Number.isFinite(beforeDistance)&&beforeDistance>0
        ?Math.max(0,(beforeDistance-best.cost)/beforeDistance):0
    };
  }
  return Object.freeze({routeCost,nearestNeighbor,farthestInsertion,optimizeRouteOrder});
});
