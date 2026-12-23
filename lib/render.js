function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[character]);
}

function safeJson(value) {
  return JSON.stringify(value).replace(/[<>&\u2028\u2029]/g, (character) => ({
    '<': '\\u003c',
    '>': '\\u003e',
    '&': '\\u0026',
    '\u2028': '\\u2028',
    '\u2029': '\\u2029',
  })[character]);
}

function renderStandaloneHtml(title, tweets) {
  const serializedTweets = safeJson(tweets);
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escapeHtml(title)}</title>
<style>
:root{color-scheme:light dark;--bg:#f3f6f4;--card:#fff;--fg:#14231f;--mute:#56685f;--line:#d5dfd9;--accent:#0b6e55}
@media(prefers-color-scheme:dark){:root{--bg:#0f1714;--card:#17221e;--fg:#e6efea;--mute:#9db1a7;--line:#2a3a33;--accent:#5fd0ab}}
body{margin:0;background:var(--bg);color:var(--fg);font:16px/1.5 system-ui,sans-serif}
main{max-width:640px;margin:auto;padding:24px 16px 48px}
h1{font-size:1.6rem;line-height:1.2;margin:0 0 8px}
.sub{color:var(--mute)}
.bar{position:sticky;top:0;background:var(--bg);padding:8px 0}
input{box-sizing:border-box;width:100%;padding:10px 12px;font:inherit;border:1px solid var(--line);border-radius:8px;background:var(--card);color:var(--fg)}
ol{list-style:none;margin:8px 0 0;padding:0;display:grid;gap:12px}
li{background:var(--card);border:1px solid var(--line);border-radius:10px;padding:14px}
.head{display:flex;justify-content:space-between;color:var(--mute);font-size:.85rem}
.text{white-space:pre-wrap;overflow-wrap:anywhere;margin:8px 0 12px}
.actions{display:flex;gap:8px;flex-wrap:wrap}
button,a{font:600 .95rem system-ui,sans-serif;padding:9px 16px;border-radius:8px;border:1px solid var(--accent);cursor:pointer;text-decoration:none}
button{background:var(--accent);color:#fff}
a{color:var(--accent)}
:focus-visible{outline:3px solid var(--accent);outline-offset:2px}
</style>
</head>
<body>
<main>
<h1>${escapeHtml(title)}</h1>
<p class="sub">${tweets.length} tweets. Copy one or post it on X.</p>
<div class="bar"><input id="q" type="search" placeholder="Search tweets" aria-label="Search tweets"></div>
<p class="sub" id="status" role="status"></p>
<ol id="list"></ol>
</main>
<script>
const T=${serializedTweets};
const list=document.getElementById('list'),status=document.getElementById('status');
T.forEach(({text,length},i)=>{
 const item=document.createElement('li');
 const head=document.createElement('div');head.className='head';
 const number=document.createElement('span');number.textContent='Tweet '+(i+1);
 const count=document.createElement('span');count.textContent=length+' / 280';
 head.append(number,count);
 const body=document.createElement('div');body.className='text';body.textContent=text;
 const actions=document.createElement('div');actions.className='actions';
 const copy=document.createElement('button');copy.type='button';copy.textContent='Copy';
 const copied=()=>{copy.textContent='Copied';status.textContent='Tweet '+(i+1)+' copied';setTimeout(()=>copy.textContent='Copy',2000)};
 const fallback=()=>{const range=document.createRange();range.selectNodeContents(body);const selection=getSelection();selection.removeAllRanges();selection.addRange(range);let ok=false;try{ok=document.execCommand('copy')}catch{}selection.removeAllRanges();if(ok)copied();else status.textContent='Text selected. Use your device\\'s Copy command.'};
 copy.addEventListener('click',()=>navigator.clipboard?navigator.clipboard.writeText(text).then(copied,fallback):fallback());
 const post=document.createElement('a');post.textContent='Post on X';post.target='_blank';post.rel='noopener';post.href='https://twitter.com/intent/tweet?text='+encodeURIComponent(text);
 actions.append(copy,post);item.append(head,body,actions);list.append(item);
});
document.getElementById('q').addEventListener('input',event=>{const query=event.target.value.toLowerCase();let count=0;[...list.children].forEach((item,index)=>{item.hidden=!T[index].text.toLowerCase().includes(query);if(!item.hidden)count++});status.textContent=query?count+' matching':''});
</script>
</body>
</html>`;
}

module.exports = { renderStandaloneHtml };
