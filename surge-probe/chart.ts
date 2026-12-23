export type Point={x:number,y:number}
export const styles:number[][]=[[],[5,3],[9,3,2,3],[2,3]]
export function axis(values:number[]){
 const v=values.filter(x=>Number.isFinite(x)&&x>=0)
 if(!v.length)return {low:0,high:100,mid:50}
 const min=Math.min(...v),max=Math.max(...v),pad=Math.max(5,(max-min)*.08)
 const target=Math.max(20,(max-min+2*pad)/2),m=10**Math.floor(Math.log10(target)),step=[1,2,2.5,5,10].map(x=>x*m).find(x=>x>=target)??10*m
 let low=Math.max(0,Math.floor((min-pad)/step)*step),high=low+2*step
 if(high<max+pad){high+=step}
 const span=high-low
 return {low,high,mid:low+span/2}
}
export function segments(samples:[number,number|null][],project:(t:number,v:number)=>Point,gap:number){
 const groups:Point[][]=[];let current:Point[]=[],last:number|null=null
 for(const [stamp,value] of samples){
  if(!Number.isFinite(stamp)||value===null||!Number.isFinite(value)){if(current.length)groups.push(current);current=[];last=null;continue}
  if(last!==null&&(stamp-last>gap||stamp<=last)){if(current.length)groups.push(current);current=[]}
  current.push(project(stamp,value));last=stamp
 }
 if(current.length)groups.push(current)
 return groups
}
// Bounded monotone cubic interpolation. Control points never exceed the two adjacent sample values.
export function controls(points:Point[]){
 const slopes=points.slice(0,-1).map((p,i)=>{const q=points[i+1];return (q.y-p.y)/Math.max(1e-6,q.x-p.x)})
 const tangent=points.map((_,i)=>{if(i===0)return slopes[0]??0;if(i===points.length-1)return slopes[i-1]??0;const a=slopes[i-1],b=slopes[i];return a*b<=0?0:2*a*b/(a+b)})
 return points.slice(0,-1).map((p,i)=>{
  const q=points[i+1],dx=q.x-p.x,min=Math.min(p.y,q.y),max=Math.max(p.y,q.y)
  let c1=Math.min(max,Math.max(min,p.y+tangent[i]*dx/3)),c2=Math.min(max,Math.max(min,q.y-tangent[i+1]*dx/3))
  // Preserve monotonicity of the control polygon (including sharply changing intervals).
  if((q.y>=p.y&&c1>c2)||(q.y<p.y&&c1<c2)){const mid=(c1+c2)/2;c1=mid;c2=mid}
  return {to:q,c1:{x:p.x+dx/3,y:c1},c2:{x:q.x-dx/3,y:c2}}
 })
}
export function drawLine(path:any,groups:Point[][]){
 for(const group of groups){
  if(!group.length)continue
  path.move(group[0])
  for(const {to,c1,c2} of controls(group)){if(typeof path.addCurve==="function")path.addCurve(to,c1,c2);else path.addLine(to)}
 }
}
