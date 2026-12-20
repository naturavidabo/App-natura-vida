/* Read-only city reference lookup. Coordinates stay in this browser. */
(function(global){
  'use strict';
  const script=document.currentScript;
  const url=script?new URL('../geodata/santa-cruz-referencias-v1.json',script.src):null;
  let mapPromise=null;
  const bestRoadDistance=65;
  const maxLandmarkDistance=95;
  function pointInCity(data,lat,lng){
    const [w,s,e,n]=data.bbox||[];
    return Number.isFinite(lat)&&Number.isFinite(lng)&&lng>=w&&lng<=e&&lat>=s&&lat<=n;
  }
  function findNearestPinReference(data,lat,lng){
    if(!data||data.version!==1||!pointInCity(data,lat,lng))return null;
    const scale=data.scale,cell=data.cell;
    if(!Number.isFinite(scale)||!Number.isFinite(cell)||scale<=0||cell<=0)return null;
    const x=(lng-data.bbox[0])*scale,y=(lat-data.bbox[1])*scale;
    const cx=Math.floor(x/cell),cy=Math.floor(y/cell);
    const xfactor=Math.cos(lat*Math.PI/180)*111320/scale,yfactor=110574/scale;
    const roadIds=new Set(),poiIds=new Set();
    for(let dx=-1;dx<=1;dx++)for(let dy=-1;dy<=1;dy++){
      const bin=data.bins?.[(cx+dx)+','+(cy+dy)];
      if(!bin)continue;
      for(const id of bin[0])roadIds.add(id);
      for(const id of bin[1])poiIds.add(id);
    }
    const namedDistances=new Map();
    for(const id of roadIds){
      const row=data.segments[id];if(!row)continue;
      const [name,a,b,c,d]=row,named=data.names[name];if(!named)continue;
      const ax=(a-x)*xfactor,ay=(b-y)*yfactor,bx=(c-x)*xfactor,by=(d-y)*yfactor;
      const vx=bx-ax,vy=by-ay,den=vx*vx+vy*vy;
      const k=den?Math.max(0,Math.min(1,-(ax*vx+ay*vy)/den)):0;
      const meters=Math.hypot(ax+k*vx,ay+k*vy);
      namedDistances.set(named,Math.min(namedDistances.get(named)??Infinity,meters));
    }
    const roads=[...namedDistances].filter(([,d])=>d<=bestRoadDistance).sort((a,b)=>a[1]-b[1]||a[0].localeCompare(b[0],'es'));
    let place=null;
    for(const id of poiIds){
      const row=data.places[id];if(!row)continue;
      const [name,a,b]=row,meters=Math.hypot((a-x)*xfactor,(b-y)*yfactor);
      if(data.names[name]&&meters<=maxLandmarkDistance&&(!place||meters<place.meters))place={name:data.names[name],meters};
    }
    if(roads.length){
      const [name,meters]=roads[0],second=roads[1];
      const junction=second&&second[1]<42&&second[1]-meters<13;
      return {label:'Cerca de '+name+(junction?' y '+second[0]:''),kind:'street',meters:Math.round(meters)};
    }
    return place?{label:'Cerca de '+place.name,kind:'landmark',meters:Math.round(place.meters)}:null;
  }
  function load(){
    if(!url||url.origin!==global.location.origin)return Promise.reject(Error('invalid source'));
    if(!mapPromise)mapPromise=fetch(url.href,{credentials:'same-origin',redirect:'error'})
      .then(response=>{if(!response.ok)throw Error('address data unavailable');return response.json()})
      .catch(error=>{mapPromise=null;throw error});
    return mapPromise;
  }
  global.nvFindPinReferenceV131=findNearestPinReference;
  global.nvSuggestPinReferenceV131=async function(lat,lng){
    if(!pointInCity({bbox:[-63.31,-17.93,-63.05,-17.63]},lat,lng))return null;
    return findNearestPinReference(await load(),lat,lng);
  };
})(window);
