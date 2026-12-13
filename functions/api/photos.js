const API="https://api.github.com",OWNER="nar4frame",REPO="nar4frame-v5",BRANCH="main",DATA_PATH="data/photos.json";
function json(data,status=200){return new Response(JSON.stringify(data),{status,headers:{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store"}});}
function slugify(s){return s.normalize("NFKD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"").slice(0,60)||"photo";}
async function gh(path,token,options={}){const r=await fetch(API+path,{...options,headers:{"Accept":"application/vnd.github+json","Authorization":`Bearer ${token}`,"X-GitHub-Api-Version":"2022-11-28",...(options.headers||{})}});const data=await r.json().catch(()=>({}));if(!r.ok)throw Error(data.message||`GitHub API error ${r.status}`);return data;}
export async function onRequestGet({env}) {
  const headers = {
    "Authorization": `Bearer ${env.GITHUB_TOKEN}`,
    "Accept": "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28"
  };

  const user = await fetch("https://api.github.com/user", {headers});
  const repo = await fetch(
    "https://api.github.com/repos/nar4frame/nar4frame-v5",
    {headers}
  );

  return json({
    token_status: user.status,
    repository_status: repo.status,
    repository: repo.ok ? "Accessible" : "Not accessible",
    details: await repo.json()
  });
}
export async function onRequestPost({request,env}){try{
if(!env.ADMIN_KEY||!env.GITHUB_TOKEN)return json({error:"Admin is not configured."},500);
if(request.headers.get("X-Admin-Key")!==env.ADMIN_KEY)return json({error:"Invalid Admin Key."},401);
if(Number(request.headers.get("Content-Length")||0)>10_000_000)return json({error:"Image payload too large."},413);
const b=await request.json(),category=String(b.category||""),title=String(b.title||"").trim(),location=String(b.location||"").trim(),imageBase64=String(b.imageBase64||"");
if(!["landscape","nature"].includes(category))return json({error:"Invalid collection."},400);
if(!title||title.length>90)return json({error:"Enter a title (maximum 90 characters)."},400);
if(!imageBase64||imageBase64.length>9_500_000)return json({error:"Image missing or too large."},400);
const now=new Date(),stamp=now.toISOString().replace(/[-:T.Z]/g,"").slice(0,14),filename=`${category}-${stamp}-${slugify(title)}.webp`,imagePath=`images/uploads/${filename}`,token=env.GITHUB_TOKEN;
let photos=[],dataSha=null;
try{const old=await gh(`/repos/${OWNER}/${REPO}/contents/${DATA_PATH}?ref=${BRANCH}`,token);dataSha=old.sha;photos=JSON.parse(atob(old.content.replace(/\n/g,"")));if(!Array.isArray(photos))photos=[];}catch(e){if(!String(e.message).includes("Not Found"))throw e;}
await gh(`/repos/${OWNER}/${REPO}/contents/${imagePath}`,token,{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify({message:`Add ${category} photo: ${title}`,content:imageBase64,branch:BRANCH})});
const photo={id:`${stamp}-${slugify(title)}`,category,title,location,image:imagePath,createdAt:now.toISOString()};photos.unshift(photo);
const encoded=btoa(unescape(encodeURIComponent(JSON.stringify(photos,null,2))));
await gh(`/repos/${OWNER}/${REPO}/contents/${DATA_PATH}`,token,{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify({message:"Update gallery photo index",content:encoded,branch:BRANCH,...(dataSha?{sha:dataSha}:{})})});
return json({success:true,photo});
}catch(e){return json({error:e.message||"Upload failed."},500);}}
