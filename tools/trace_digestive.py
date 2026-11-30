"""Approximate educational flow paths from BodyParts3D segment surfaces.
Requires numpy, scipy, scikit-image, trimesh, networkx. Not a clinical lumen model.
"""
import sys,pathlib,json,argparse,itertools
import numpy as np
import trimesh,networkx as nx
from skimage.morphology import skeletonize
from scipy.ndimage import binary_fill_holes

p=argparse.ArgumentParser();p.add_argument('--source',required=True);args=p.parse_args()
source=pathlib.Path(args.source)/'bp3d'/'partof_BP3D_4.0_obj_99'
repo=pathlib.Path(__file__).resolve().parents[1]
cache={}
def trace(file):
    if file in cache:return cache[file].copy()
    mesh=trimesh.load(source/(file+'.obj'),force='mesh',process=True)
    vox=mesh.voxelized(pitch=2.0).fill()
    mask=np.pad(vox.matrix,1)
    points=np.argwhere(skeletonize(mask))
    g=nx.Graph();lookup={tuple(v):i for i,v in enumerate(points)}
    for i,v in enumerate(points):
        for d in itertools.product((-1,0,1),repeat=3):
            if d==(0,0,0):continue
            j=lookup.get(tuple(v+np.array(d)))
            if j is not None and j>i:g.add_edge(i,j,weight=float(np.linalg.norm(d)))
    if not len(g):
        # Extremely thin source patches use their principal-axis slice centers.
        v=np.asarray(mesh.vertices);_,_,axes=np.linalg.svd(v-v.mean(0),full_matrices=False)
        t=(v-v.mean(0))@axes[0];bounds=np.linspace(t.min(),t.max(),10)
        line=np.array([v[(t>=a)&(t<=b)].mean(0) for a,b in zip(bounds[:-1],bounds[1:]) if np.any((t>=a)&(t<=b))])
    else:
        g=g.subgraph(max(nx.connected_components(g),key=len)).copy()
        seed=next(iter(g));a=max(nx.single_source_dijkstra_path_length(g,seed,weight='weight'),key=nx.single_source_dijkstra_path_length(g,seed,weight='weight').get)
        distances=nx.single_source_dijkstra_path_length(g,a,weight='weight');b=max(distances,key=distances.get)
        ids=nx.shortest_path(g,a,b,weight='weight');line=vox.indices_to_points(points[ids]-1)
    # Source: x/right-left, y/anterior-posterior, z/up in millimeters.
    line=np.column_stack((line[:,0]*.001,line[:,2]*.001-.74,-(line[:,1]+100)*.001))
    cache[file]=line
    return line.copy()

def chain(files,start,end=None):
    pending={f:trace(f) for f in files};ordered=[];current=np.asarray(start)
    while pending:
        options=[(np.linalg.norm(current-a[e]),f,e) for f,a in pending.items() for e in (0,-1)]
        distance,f,e=min(options,key=lambda x:x[0]);line=pending.pop(f)
        if e==-1:line=line[::-1]
        ordered.append(line);current=line[-1]
    start=np.asarray(start);end=np.asarray(end) if end is not None else None
    cost=lambda a,b:float(np.linalg.norm(a-b)**2+.004*np.linalg.norm(a-b))
    # 2-opt reversals preserve the traced lumen inside every original segment.
    for _ in range(60):
        best=0;change=None;n=len(ordered)
        for i in range(n):
            a=start if i==0 else ordered[i-1][-1]
            for j in range(i,n):
                b=end if j==n-1 else ordered[j+1][0]
                old=cost(a,ordered[i][0])+(cost(ordered[j][-1],b) if b is not None else 0)
                new=cost(a,ordered[j][-1])+(cost(ordered[i][0],b) if b is not None else 0)
                if old-new>best+1e-10:best=old-new;change=(i,j)
        if change is None:break
        i,j=change;ordered[i:j+1]=[line[::-1] for line in ordered[i:j+1][::-1]]
    result=[start];gaps=[]
    for line in ordered:gaps.append(float(np.linalg.norm(result[-1]-line[0])));result.extend(line)
    if end is not None:result.append(np.asarray(end))
    return np.array(result),max(gaps,default=0)

esophagus=trace('FJ2563');esophagus=esophagus if esophagus[0,1]>esophagus[-1,1] else esophagus[::-1]
duodenum=trace('FJ2573')
# Proximal duodenum starts at the source stomach's pyloric (patient-right) side.
duodenum=duodenum if duodenum[0,0]<duodenum[-1,0] else duodenum[::-1]
jej,gapj=chain(['FJ'+str(i) for i in range(2606,2629)],duodenum[-1])
cecum=trace('FJ2599');cecum_start=cecum[np.argmin(cecum[:,1])]
ile,gapi=chain(['FJ'+str(i) for i in range(2574,2606) if i!=2599],jej[-1],cecum_start)
small=np.concatenate((duodenum,jej[1:],ile[1:]))
rectum=trace('FJ2571');rectum=rectum if rectum[0,1]>rectum[-1,1] else rectum[::-1]
colon,gapc=chain(['FJ2599','FJ2566','FJ2572','FJ2567'],small[-1],rectum[0])
colon=np.concatenate((colon,[rectum[0]]))

def thin(a,step=3):return np.round(np.concatenate((a[::step],[a[-1]])),5).tolist()
data={'license':'CC-BY-SA-2.1-JP','source':'BodyParts3D 4.0 / DBCLS','method':'Voxel skeletons of atlas surfaces with illustrative joins; not patient-specific lumens.','esophagus':thin(esophagus),'smallIntestine':thin(small),'largeIntestine':thin(colon),'rectum':thin(rectum),'duodenum':thin(duodenum),'joins':{'jejunal_max_gap_m':round(gapj,4),'ileal_max_gap_m':round(gapi,4),'colonic_max_gap_m':round(gapc,4)}}
(repo/'docs/digestive/assets/flow-paths.json').write_text(json.dumps(data,indent=2))
print(json.dumps({k:len(data[k]) for k in ['esophagus','smallIntestine','largeIntestine','rectum']}));print(data['joins'])
