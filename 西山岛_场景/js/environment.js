/* Shared environment state. World axes: east +X, south +Z, up +Y. */
(function(global){
  'use strict';
  const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
  const finite=(value,fallback)=>Number.isFinite(Number(value))?Number(value):fallback;
  const smooth=(a,b,x)=>{const t=clamp((x-a)/(b-a),0,1);return t*t*(3-2*t)};
  const wrap=h=>((h%24)+24)%24;
  const presets=Object.freeze({clear:{softness:.36,wind:.38,visibility:12},soft:{softness:.82,wind:.52,visibility:9},mist:{softness:.25,wind:.15,visibility:2.5}});
  function solar(hour,latitude=31.11,longitude=120.27,dayOfYear=145){
    const rad=Math.PI/180,lat=latitude*rad,decl=23.44*rad*Math.sin(2*Math.PI*(284+dayOfYear)/365);
    const h=(hour-12+(longitude-120)/15)*Math.PI/12;
    const east=-Math.cos(decl)*Math.sin(h),north=Math.cos(lat)*Math.sin(decl)-Math.sin(lat)*Math.cos(decl)*Math.cos(h),up=Math.sin(lat)*Math.sin(decl)+Math.cos(lat)*Math.cos(decl)*Math.cos(h);
    return {direction:[east,up,-north],altitude:up,day:smooth(-.09,.15,up),twilight:1-smooth(.015,.28,Math.abs(up))};
  }
  function create(initial={}){
    const state={hour:15.5,clock:0,softness:.36,wind:.38,windDirection:115,visibility:12,timeRunning:false,animationPaused:false,quality:'balanced',latitude:31.11,longitude:120.27,...initial};
    function set(patch){
      for(const [key,min,max] of [['softness',0,1],['wind',0,1],['visibility',1,24],['windDirection',0,359],['latitude',-89,89],['longitude',-180,180]])if(key in patch)state[key]=clamp(finite(patch[key],state[key]),min,max);
      if('hour' in patch)state.hour=wrap(finite(patch.hour,state.hour));
      if('clock' in patch)state.clock=Math.max(0,finite(patch.clock,state.clock));
      for(const key of ['timeRunning','animationPaused'])if(key in patch)state[key]=!!patch[key];
      if(['balanced','fine'].includes(patch.quality))state.quality=patch.quality;
      return snapshot();
    }
    function snapshot(){const s=solar(state.hour,state.latitude,state.longitude);return {...state,solar:s,night:1-s.day,windVector:[-Math.sin(state.windDirection*Math.PI/180),Math.cos(state.windDirection*Math.PI/180)]};}
    function update(elapsed){
      const dt=clamp(finite(elapsed,0),0,.1);
      if(!state.animationPaused)state.clock+=dt;
      if(state.timeRunning)state.hour=wrap(state.hour+dt*.05);
      return snapshot();
    }
    set(initial);
    return {set,snapshot,update,preset(name){return presets[name]?set(presets[name]):snapshot()}};
  }
  global.XSEnvironment=Object.freeze({create,solar,presets,smooth,wrap,version:'1.0.0'});
})(typeof window==='undefined'?globalThis:window);
