/* Road-distance route ordering for CustomerStudio Route Planner.
   Uses OSRM Table road distances to reduce backtracking. Supports a fixed
   first customer: the reachable stop with the shortest road distance from depot. */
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
  function closestStopFromDepot(matrix){
    let selected=-1,best=Infinity;
    for(let i=1;i<matrix.length;i++){
      const distance=edge(matrix,0,i);
      if(distance<best||(distance===best&&(selected<0||i<selected))){
        best=distance;selected=i;
      }
    }
    if(selected<0||!Number.isFinite(best)){
      throw new Error('Tidak ada customer yang dapat dijangkau melalui jalan dari depo untuk kunjungan pertama.');
    }
    return {index:selected,distance:best};
  }
  function nearestNeighbor(matrix,fixedFirstIndex=null){
    const size=matrix.length,order=[0],remaining=new Set();
    for(let i=1;i<size;i++)remaining.add(i);
    if(Number.isInteger(fixedFirstIndex)&&fixedFirstIndex>0&&fixedFirstIndex<size){
      order.push(fixedFirstIndex);remaining.delete(fixedFirstIndex);
    }
    while(remaining.size){
      const current=order[order.length-1];
      let selected=-1,best=Infinity;
      for(const candidate of remaining){
        const d=edge(matrix,current,candidate);
        if(d<best||(d===best&&(selected<0||candidate<selected))){best=d;selected=candidate;}
      }
      if(selected<0||!Number.isFinite(best))selected=Math.min(...remaining);
      order.push(selected);remaining.delete(selected);
    }
    return order;
  }
  function farthestInsertion(matrix,fixedFirstIndex=null){
    const size=matrix.length;
    if(size<=1)return [0];
    let first=fixedFirstIndex;
    if(!Number.isInteger(first)||first<=0||first>=size){
      let farthest=1,best=-Infinity;
      for(let i=1;i<size;i++){
        const d=edge(matrix,0,i);
        if(Number.isFinite(d)&&d>best){best=d;farthest=i;}
      }
      first=farthest;
    }
    const order=[0,first],remaining=new Set();
    for(let i=1;i<size;i++)if(i!==first)remaining.add(i);
    while(remaining.size){
      let selected=-1,selectedSpread=-Infinity;
      for(const node of remaining){
        let nearest=Infinity;
        for(const placed of order){
          nearest=Math.min(nearest,edge(matrix,node,placed),edge(matrix,placed,node));
        }
        if(nearest>selectedSpread||(nearest===selectedSpread&&(selected<0||node<selected))){
          selectedSpread=nearest;selected=node;
        }
      }
      let bestOrder=null,bestCost=Infinity;
      const minPosition=Number.isInteger(fixedFirstIndex)?2:1;
      for(let pos=minPosition;pos<=order.length;pos++){
        const candidate=[...order.slice(0,pos),selected,...order.slice(pos)];
        const cost=routeCost(matrix,candidate);
        if(cost<bestCost){bestCost=cost;bestOrder=candidate;}
      }
      if(!bestOrder)return nearestNeighbor(matrix,fixedFirstIndex);
      order.splice(0,order.length,...bestOrder);
      remaining.delete(selected);
    }
    return order;
  }
  function improveTwoOpt(matrix,seed,maxPasses=16,fixedPrefixLength=1){
    let order=[...seed],currentCost=routeCost(matrix,order);
    for(let pass=0;pass<maxPasses;pass++){
      let bestOrder=order,bestCost=currentCost;
      for(let i=fixedPrefixLength;i<order.length-1;i++){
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
  function improveRelocations(matrix,seed,maxPasses=4,fixedPrefixLength=1){
    let order=[...seed],currentCost=routeCost(matrix,order);
    for(let pass=0;pass<maxPasses;pass++){
      let bestOrder=order,bestCost=currentCost;
      for(let from=fixedPrefixLength;from<order.length;from++){
        const node=order[from],without=order.slice();
        without.splice(from,1);
        for(let to=fixedPrefixLength;to<=without.length;to++){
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
  function optimizeRouteOrder(matrix,initialOrder,options={}){
    if(!validMatrix(matrix))throw new TypeError('Matriks jarak jalan OSRM tidak valid.');
    const size=matrix.length;
    if(size===1)return {order:[0],beforeDistance:0,distance:0,improvement:0,firstStopIndex:null,firstStopDistance:null};

    const fixedFirst=options.fixedFirstStop===true;
    const first= fixedFirst ? closestStopFromDepot(matrix) : null;
    const fixedFirstIndex=first?.index??null;
    const fixedPrefixLength=fixedFirst?2:1;

    const initial=isPermutation(initialOrder,size)?[...initialOrder]:nearestNeighbor(matrix,fixedFirstIndex);
    const seed=fixedFirst
      ?[0,fixedFirstIndex,...initial.filter(i=>i!==0&&i!==fixedFirstIndex)]
      :initial;
    const candidates=[
      seed,
      nearestNeighbor(matrix,fixedFirstIndex),
      farthestInsertion(matrix,fixedFirstIndex)
    ];
    let best={order:seed,cost:routeCost(matrix,seed)};
    for(const candidate of candidates){
      let refined=improveTwoOpt(matrix,candidate,16,fixedPrefixLength);
      refined=improveRelocations(matrix,refined.order,4,fixedPrefixLength);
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
        ?Math.max(0,(beforeDistance-best.cost)/beforeDistance):0,
      firstStopIndex:fixedFirstIndex,
      firstStopDistance:first?.distance??null
    };
  }
  return Object.freeze({routeCost,closestStopFromDepot,nearestNeighbor,farthestInsertion,optimizeRouteOrder});
});
