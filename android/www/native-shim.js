/* EON Android: runs the bundled app locally. Server calls go to the EON API with native HTTP (no website is loaded). */
(function(){
  var API='https://aethon-eon.pages.dev',C=window.Capacitor;
  var of=window.fetch.bind(window);
  window.fetch=function(u,o){return of(typeof u==='string'&&u.indexOf('/api/')===0?API+u:u,o)};
  function plug(n){return C&&C.Plugins&&C.Plugins[n]}
  /* If the sign-in page ever returns the code to the app's own origin instead of the scheme
     (https://localhost/?code=...), finish it on the next boot. Both routes end in the same exchange. */
  function bootCode(){
    try{var m=/[?&]code=([0-9a-f]{64})/.exec(location.search||'');if(!m)return;
      var A=window.AethonAuth;if(A&&A.finish){A.finish(m[1]);}
      try{history.replaceState(null,'',location.pathname+(location.hash||''))}catch(e){}
    }catch(e){}
  }
  window.aethonDesktop={
    /* Account calls go through native HTTP, not the WebView's fetch: the app is served from
       https://localhost and the account backend does not allow that origin, so a plain fetch would
       be blocked by CORS even though the URL is right. Only the auth API host and path are accepted. */
    fetch:function(url,method,auth,body){
      if(String(url).indexOf('https://datumhq.pages.dev/api/auth/')!==0)return Promise.resolve({status:400,text:'{\"error\":\"bad_auth_url\"}'});
      var H=plug('CapacitorHttp');if(!H||!H.request)return Promise.resolve({status:0,text:'{}'});
      var h={};if(body)h['content-type']='application/json';if(auth)h.authorization='Bearer '+auth;
      return H.request({url:url,method:method||'GET',headers:h,data:body?JSON.parse(body):undefined,responseType:'text'}).then(function(r){
        var t=r&&typeof r.data==='string'?r.data:JSON.stringify(r&&r.data!=null?r.data:{});
        return {status:(r&&r.status)||0,text:t};
      }).catch(function(){return {status:0,text:'{}'}});
    },
    beginAuth:function(){return new Promise(function(res){
      var A=plug('App'),B=plug('Browser');if(!A||!B){res(null);return}
      var done=false;A.addListener('appUrlOpen',function(ev){if(done)return;var m=/[?&]code=([0-9a-f]{64})/.exec(ev.url||'');if(m){done=true;try{B.close()}catch(e){}res(m[1])}});
      B.open({url:'https://datumhq.pages.dev/?return='+encodeURIComponent('aethoneon://auth')});
    })}
  };
  if(document.readyState!=='loading')bootCode();else document.addEventListener('DOMContentLoaded',bootCode);
})();
