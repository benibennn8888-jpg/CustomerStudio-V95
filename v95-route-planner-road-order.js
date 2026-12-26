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
  function nearestNeighbor(matrix,fixedFirstIndex=null,fixedNextIndex=null){
    const size=matrix.length,order=[0],remaining=new Set();
    for(let i=1;i<size;i++)remaining.add(i);
    if(Number.isInteger(fixedFirstIndex)&&fixedFirstIndex>0&&fixedFirstIndex<size){
      order.push(fixedFirstIndex);remaining.delete(fixedFirstIndex);
    }
    if(Number.isInteger(fixedNextIndex)&&fixedNextIndex>0&&fixedNextIndex<size&&remaining.has(fixedNextIndex)){
      order.push(fixedNextIndex);remaining.delete(fixedNextIndex);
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
  function farthestInsertion(matrix,fixedFirstIndex=null,fixedNextIndex=null){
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
    if(Number.isInteger(fixedNextIndex)&&fixedNextIndex>0&&fixedNextIndex<size&&remaining.has(fixedNextIndex)){
      order.push(fixedNextIndex);remaining.delete(fixedNextIndex);
    }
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
      const minPosition=Number.isInteger(fixedNextIndex)?3:(Number.isInteger(fixedFirstIndex)?2:1);
      for(let pos=minPosition;pos<=order.length;pos++){
        const candidate=[...order.slice(0,pos),selected,...order.slice(pos)];
        const cost=routeCost(matrix,candidate);
        if(cost<bestCost){bestCost=cost;bestOrder=candidate;}
      }
      if(!bestOrder)return nearestNeighbor(matrix,fixedFirstIndex,fixedNextIndex);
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
  // Exact Held-Karp TSP for small daily routes. The depot and mandatory
  // nearest first customer are fixed; all remaining stops are searched globally.
  // At most 15 remaining stops (16 customer visits total) keeps memory bounded.
  function exactFixedFirstOrder(matrix,fixedFirstIndex,maxRemaining=15){
    const size=matrix.length;
    const remaining=[];
    for(let i=1;i<size;i++)if(i!==fixedFirstIndex)remaining.push(i);
    const count=remaining.length;
    if(count>maxRemaining)return null;
    if(count===0){
      const distance=edge(matrix,fixedFirstIndex,0);
      if(!Number.isFinite(distance))return null;
      return {order:[0,fixedFirstIndex],cost:edge(matrix,0,fixedFirstIndex)+distance};
    }
    const stateCount=1<<count;
    const costs=new Float64Array(stateCount*count);
    costs.fill(Infinity);
    const parents=new Int8Array(stateCount*count);
    parents.fill(-2);
    for(let mask=1;mask<stateCount;mask++){
      const rowOffset=mask*count;
      for(let j=0;j<count;j++){
        const bit=1<<j;
        if(!(mask&bit))continue;
        const previousMask=mask^bit;
        const cell=rowOffset+j;
        if(previousMask===0){
          const initial=edge(matrix,fixedFirstIndex,remaining[j]);
          if(Number.isFinite(initial)){
            costs[cell]=initial;
            parents[cell]=-1;
          }
          continue;
        }
        let best=Infinity,bestPrevious=-1;
        const previousOffset=previousMask*count;
        for(let k=0;k<count;k++){
          if(!(previousMask&(1<<k)))continue;
          const previousCost=costs[previousOffset+k];
          if(!Number.isFinite(previousCost))continue;
          const candidate=previousCost+edge(matrix,remaining[k],remaining[j]);
          if(candidate<best){
            best=candidate;
            bestPrevious=k;
          }
        }
        if(bestPrevious>=0){
          costs[cell]=best;
          parents[cell]=bestPrevious;
        }
      }
    }
    const fullMask=stateCount-1,fullOffset=fullMask*count;
    let bestCost=Infinity,bestLast=-1;
    for(let j=0;j<count;j++){
      const pathCost=costs[fullOffset+j];
      if(!Number.isFinite(pathCost))continue;
      const total=edge(matrix,0,fixedFirstIndex)+pathCost+edge(matrix,remaining[j],0);
      if(total<bestCost){
        bestCost=total;
        bestLast=j;
      }
    }
    if(bestLast<0||!Number.isFinite(bestCost))return null;
    const reverse=[];
    let mask=fullMask,last=bestLast;
    while(mask){
      reverse.push(remaining[last]);
      const previous=parents[mask*count+last];
      mask^=1<<last;
      last=previous;
      if(mask&&last<0)return null;
    }
    reverse.reverse();
    return {order:[0,fixedFirstIndex,...reverse],cost:bestCost};
  }


  function closestNextStopFrom(matrix,currentIndex,excluded=[]){
    const blocked=new Set([0,currentIndex,...excluded]);
    let selected=-1,best=Infinity;
    for(let i=1;i<matrix.length;i++){
      if(blocked.has(i))continue;
      const distance=edge(matrix,currentIndex,i);
      if(distance<best||(distance===best&&(selected<0||i<selected))){
        best=distance;selected=i;
      }
    }
    if(selected<0||!Number.isFinite(best)){
      throw new Error('Tidak ada toko berikutnya yang dapat dijangkau melalui jalan dari toko pertama.');
    }
    return {index:selected,distance:best};
  }

  // Exact Held-Karp solver for a fixed route prefix:
  // depot -> nearest first customer -> nearest next customer.
  // All remaining customer permutations are evaluated globally.
  function exactFixedPrefixOrder(matrix,prefix,maxRemaining=14){
    if(!validMatrix(matrix)||!Array.isArray(prefix)||prefix.length<2||prefix[0]!==0)
      throw new TypeError('Awalan rute tetap tidak valid.');
    if(new Set(prefix).size!==prefix.length||
      prefix.some(index=>!Number.isInteger(index)||index<0||index>=matrix.length))
      throw new TypeError('Titik pada awalan rute tetap tidak valid.');
    let prefixCost=0;
    for(let i=0;i<prefix.length-1;i++){
      const distance=edge(matrix,prefix[i],prefix[i+1]);
      if(!Number.isFinite(distance))return null;
      prefixCost+=distance;
    }
    const prefixSet=new Set(prefix);
    const remaining=[];
    for(let i=1;i<matrix.length;i++)if(!prefixSet.has(i))remaining.push(i);
    const count=remaining.length;
    if(count>maxRemaining)return null;
    if(count===0){
      const back=edge(matrix,prefix[prefix.length-1],0);
      if(!Number.isFinite(back))return null;
      return {order:[...prefix],cost:prefixCost+back};
    }
    const stateCount=1<<count;
    const costs=new Float64Array(stateCount*count);
    costs.fill(Infinity);
    const parents=new Int8Array(stateCount*count);
    parents.fill(-2);
    const lastPrefix=prefix[prefix.length-1];
    for(let mask=1;mask<stateCount;mask++){
      const rowOffset=mask*count;
      for(let j=0;j<count;j++){
        const bit=1<<j;
        if(!(mask&bit))continue;
        const previousMask=mask^bit;
        const cell=rowOffset+j;
        if(previousMask===0){
          const initial=edge(matrix,lastPrefix,remaining[j]);
          if(Number.isFinite(initial)){
            costs[cell]=initial;
            parents[cell]=-1;
          }
          continue;
        }
        let best=Infinity,bestPrevious=-1;
        const previousOffset=previousMask*count;
        for(let k=0;k<count;k++){
          if(!(previousMask&(1<<k)))continue;
          const previousCost=costs[previousOffset+k];
          if(!Number.isFinite(previousCost))continue;
          const candidate=previousCost+edge(matrix,remaining[k],remaining[j]);
          if(candidate<best){
            best=candidate;
            bestPrevious=k;
          }
        }
        if(bestPrevious>=0){
          costs[cell]=best;
          parents[cell]=bestPrevious;
        }
      }
    }
    const fullMask=stateCount-1,fullOffset=fullMask*count;
    let bestCost=Infinity,bestLast=-1;
    for(let j=0;j<count;j++){
      const pathCost=costs[fullOffset+j];
      if(!Number.isFinite(pathCost))continue;
      const total=prefixCost+pathCost+edge(matrix,remaining[j],0);
      if(total<bestCost){
        bestCost=total;
        bestLast=j;
      }
    }
    if(bestLast<0||!Number.isFinite(bestCost))return null;
    const reverse=[];
    let mask=fullMask,last=bestLast;
    while(mask){
      reverse.push(remaining[last]);
      const previous=parents[mask*count+last];
      mask^=1<<last;
      last=previous;
      if(mask&&last<0)return null;
    }
    reverse.reverse();
    return {order:[...prefix,...reverse],cost:bestCost};
  }


  function optimizeRouteOrder(matrix,initialOrder,options={}){
    if(!validMatrix(matrix))throw new TypeError('Matriks jarak jalan OSRM tidak valid.');
    const size=matrix.length;
    if(size===1)return {order:[0],beforeDistance:0,distance:0,improvement:0,firstStopIndex:null,firstStopDistance:null};

    const fixedFirst=options.fixedFirstStop===true;
    const first=fixedFirst?closestStopFromDepot(matrix):null;
    const fixedFirstIndex=first?.index??null;
    const fixedNext= fixedFirst&&options.fixedNearestNext===true&&size>2
      ?closestNextStopFrom(matrix,fixedFirstIndex):null;
    const fixedNextIndex=fixedNext?.index??null;
    const fixedPrefix=fixedFirst
      ?(fixedNext?[0,fixedFirstIndex,fixedNextIndex]:[0,fixedFirstIndex])
      :[0];
    const fixedPrefixLength=fixedPrefix.length;

    const initial=isPermutation(initialOrder,size)?[...initialOrder]:nearestNeighbor(matrix,fixedFirstIndex,fixedNextIndex);
    const seed=fixedFirst
      ?[...fixedPrefix,...initial.filter(i=>!fixedPrefix.includes(i))]
      :initial;
    const beforeDistance=routeCost(matrix,seed);

    // For up to 16 customer stops, solve the remaining order globally while
    // preserving both the nearest first visit and nearest next visit.
    if(fixedFirst){
      const exact=fixedNext
        ?exactFixedPrefixOrder(matrix,fixedPrefix,14)
        :exactFixedFirstOrder(matrix,fixedFirstIndex,15);
      if(exact){
        return {
          order:exact.order,
          beforeDistance:Number.isFinite(beforeDistance)?beforeDistance:null,
          distance:exact.cost,
          improvement:Number.isFinite(beforeDistance)&&beforeDistance>0
            ?Math.max(0,(beforeDistance-exact.cost)/beforeDistance):0,
          firstStopIndex:fixedFirstIndex,
          firstStopDistance:first?.distance??null,
          nextStopIndex:fixedNextIndex,
          nextStopDistance:fixedNext?.distance??null,
          optimizationMethod:fixedNext?'exact-road-distance-fixed-next':'exact-road-distance'
        };
      }
    }

    const candidates=[
      seed,
      nearestNeighbor(matrix,fixedFirstIndex,fixedNextIndex),
      farthestInsertion(matrix,fixedFirstIndex,fixedNextIndex)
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
    return {
      order:best.order,
      beforeDistance:Number.isFinite(beforeDistance)?beforeDistance:null,
      distance:best.cost,
      improvement:Number.isFinite(beforeDistance)&&beforeDistance>0
        ?Math.max(0,(beforeDistance-best.cost)/beforeDistance):0,
      firstStopIndex:fixedFirstIndex,
      firstStopDistance:first?.distance??null,
      optimizationMethod:'heuristic-road-distance'
    };
  }
  return Object.freeze({routeCost,closestStopFromDepot,closestNextStopFrom,nearestNeighbor,farthestInsertion,exactFixedFirstOrder,exactFixedPrefixOrder,optimizeRouteOrder});
});
