/* EON Android: runs the bundled app locally. Server calls go to the EON API with native HTTP (no website is loaded). */
(function(){
  var API='https://aethon-eon.pages.dev',C=window.Capacitor;
  var of=window.fetch.bind(window);
  window.fetch=function(u,o){return of(typeof u==='string'&&u.indexOf('/api/')===0?API+u:u,o)};
  function plug(n){return C&&C.Plugins&&C.Plugins[n]}
  window.aethonDesktop={
    beginAuth:function(){return new Promise(function(res){
      var A=plug('App'),B=plug('Browser');if(!A||!B){res(null);return}
      var done=false,handles=[],timer=null;
      /* resolve once, and always release the listeners (they used to pile up on every sign-in attempt) */
      function finish(v){
        if(done)return;done=true;clearTimeout(timer);
        handles.forEach(function(h){try{Promise.resolve(h).then(function(x){if(x&&x.remove)x.remove()})}catch(e){}});
        res(v)
      }
      handles.push(A.addListener('appUrlOpen',function(ev){var m=/[?&]code=([0-9a-f]{64})/.exec((ev&&ev.url)||'');if(m){try{B.close()}catch(e){}finish(m[1])}}));
      /* the user closed the browser without signing in: give the deep link a moment to arrive, then stop waiting */
      if(B.addListener)handles.push(B.addListener('browserFinished',function(){setTimeout(function(){finish(null)},1500)}));
      timer=setTimeout(function(){try{B.close()}catch(e){}finish(null)},300000);
      B.open({url:'https://aethongroup.pages.dev/?return='+encodeURIComponent('eon://auth')})
    })}
  };
})();
