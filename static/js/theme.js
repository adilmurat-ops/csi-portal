(function(){var t=null,a=null;try{t=localStorage.getItem('csi-theme');a=localStorage.getItem('csi-analyst')}catch(e){}
if(!t){t=window.matchMedia&&matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'}
var h=document.documentElement;h.setAttribute('data-theme',t);if(a==='1')h.setAttribute('data-analyst','1')})();
