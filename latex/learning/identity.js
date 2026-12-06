(function(root){'use strict';
const clean=s=>String(s??'').normalize('NFC').trim().replace(/\s+/gu,' ');
const normalize=s=>clean(s).toLocaleLowerCase('vi-VN');
async function alias(s){const h=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(normalize(s)));return 'hs-'+Array.from(new Uint8Array(h),v=>v.toString(16).padStart(2,'0')).join('').slice(0,48)+'@toan2503.invalid'}
async function emailFor(s){return clean(s).includes('@')?clean(s):alias(s)}
const api={clean,normalize,alias,emailFor};if(typeof module==='object'&&module.exports)module.exports=api;else root.ToanIdentity=api;
})(globalThis);
