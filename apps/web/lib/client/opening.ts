// What is seen before the app is: how it opens, and what there is to look at when the whole of it takes
// long to come. Both lie over the page, and never in its way.

/** The app has been opened in this tab: what comes after that is getting about in it. */
export const OPENED = "cr-opened";

/** Drawn is not shown yet: Safari shows what a worker draws when the page has a moment for it. The ground
 * under the first picture stays for so long, or there would be a hole; it is seen through much later. */
const SHOWN_MS = 400;

/**
 * Runs once the page is there, before it is painted. Started from its icon or in a new tab, and not
 * come back to, loaded again or led to by a link, Cascade opens: a canvas over the page is drawn on by
 * a worker (workers/opening.worker.ts). A touch or a key ends it. It is the same
 * for whoever is signed out, and is led to the passcode at once, and in the demo.
 */
export const OPENING_SCRIPT = `(function(){try{var d=document,h=d.documentElement,n=performance.getEntriesByType("navigation")[0],b=sessionStorage.getItem("${OPENED}");sessionStorage.setItem("${OPENED}","1");if(b||!/^\\/(signin|demo|demo\\/signin)?$/.test(location.pathname)||location.search||!n||n.type!=="navigate"||d.visibilityState!=="visible"||matchMedia("(prefers-reduced-motion:reduce)").matches||!HTMLCanvasElement.prototype.transferControlToOffscreen)return;var c=d.createElement("canvas"),k=h.dataset.theme==="night"||!h.dataset.theme&&matchMedia("(prefers-color-scheme:dark)").matches;c.className="opening";c.ariaHidden="true";d.body.append(c);var w=new Worker("/demo/workers/opening.js"),o=c.transferControlToOffscreen(),e=function(){clearTimeout(t);w.terminate();c.remove();removeEventListener("keydown",e,true);dispatchEvent(new Event("cr-open"))},t=setTimeout(e,4500),f=0;setTimeout(function(){if(!f)e()},1200);w.onerror=e;w.onmessage=function(m){if(m.data==="drawn"){f=1;setTimeout(function(){c.dataset.drawn=""},${SHOWN_MS})}else e()};w.postMessage({canvas:o,width:innerWidth,height:innerHeight,dense:Math.min(2,devicePixelRatio||1),night:k},[o]);addEventListener("keydown",e,true);c.onclick=e}catch(e){}})()`;

/** An app that is here within this shows nothing while it comes. */
const PATIENT_MS = 700;
/**
 * While the whole app is on its way, a boat at sea. It is fetched when it is needed, comes after the
 * opening, and goes as soon as the app is there (the shell takes `data-coming` away).
 */
export const WAITING_SCRIPT = `(function(){try{var d=document,h=d.documentElement,l=function(){if(!("coming"in h.dataset))return;if(d.querySelector(".opening"))return addEventListener("cr-open",l,{once:true});var e=d.createElement("div");e.className="on-the-way";e.innerHTML="<div class='art'></div>";d.body.append(e);fetch("/demo/pictures/way.svg").then(function(r){return r.ok?r.text():""}).then(function(t){e.firstChild.innerHTML=t}).catch(function(){});new MutationObserver(function(_,o){if("coming"in h.dataset)return;o.disconnect();e.style.opacity="0";setTimeout(function(){e.remove()},360)}).observe(h,{attributes:true})};if(!/^\\/(signin|setup|demo)/.test(location.pathname)){h.dataset.coming="";setTimeout(l,${PATIENT_MS})}}catch(e){}})()`;
