"""Adapt BodyParts3D 4.0 surfaces to an independent-organ educational GLB.
Run in Blender 5.2: --background --python tools/build_digestive.py -- --source PATH
Source data CC BY-SA 2.1 Japan, DBCLS. Derived geometry uses the same licence.
"""
import bpy, bmesh, math, json, pathlib, sys, argparse
from mathutils import Vector
from mathutils.noise import noise_vector

args=argparse.ArgumentParser()
args.add_argument('--source',required=True)
opt=args.parse_args(sys.argv[sys.argv.index('--')+1:])
repo=pathlib.Path(__file__).resolve().parents[1]
source=pathlib.Path(opt.source)/'bp3d'/'partof_BP3D_4.0_obj_99'
out=repo/'docs'/'digestive'/'assets'; out.mkdir(parents=True,exist_ok=True)
review=repo/'assets'/'review'; review.mkdir(parents=True,exist_ok=True)
blend=repo/'assets'/'src';blend.mkdir(parents=True,exist_ok=True)
bpy.ops.object.select_all(action='SELECT');bpy.ops.object.delete(use_global=False)
scene=bpy.context.scene;scene.unit_settings.system='METRIC';scene.unit_settings.scale_length=1
collection=bpy.data.collections.new('ASSET_Digestive');scene.collection.children.link(collection)

def read_obj(ids):
    verts=[];faces=[]
    for file_id in ids:
        offset=len(verts)
        for line in (source/(file_id+'.obj')).read_text().splitlines():
            if line.startswith('v '):
                x,y,z=map(float,line.split()[1:4]);verts.append((x*.001,(y+100)*.001,z*.001-.74))
            elif line.startswith('f '):faces.append(tuple(int(w.split('/')[0])-1+offset for w in line.split()[1:]))
    return verts,faces

def material(name,color,alpha=1):
    mat=bpy.data.materials.new('M_'+name);mat.diffuse_color=(*color,alpha)
    bsdf=next(n for n in mat.node_tree.nodes if n.type=='BSDF_PRINCIPLED')
    bsdf.inputs['Base Color'].default_value=(*color,1);bsdf.inputs['Roughness'].default_value=.4
    bsdf.inputs['Alpha'].default_value=alpha
    if alpha<1:mat.surface_render_method='BLENDED'
    return mat

spec={
 'mouth':(['FJ1252','FJ1253','FJ2761'],(0.64,.23,.22)),
 'esophagus':(['FJ2563'],(.63,.29,.28)),
 'stomach':(['FJ2564'],(.73,.36,.32)),
 'liver':(['FJ2409','FJ2816','FJ2818','FJ2819','FJ2820','FJ2821','FJ2822','FJ2823','FJ2824'],(.39,.105,.065)),
 'gallbladder':(['FJ2817'],(.22,.31,.11)),
 'pancreas':(['FJ1895'],(.69,.43,.18)),
 'small-intestine':(['FJ'+str(i) for i in range(2573,2629) if i!=2599],(.78,.43,.36)),
 'large-intestine':(['FJ2566','FJ2567','FJ2572','FJ2599'],(.63,.28,.25)),
 'rectum':(['FJ2571'],(.58,.23,.25)),
}
models=[];manifest={};qa={}
def clean(obj,union=False):
    bpy.context.view_layer.objects.active=obj;obj.select_set(True)
    if union:
        mod=obj.modifiers.new('Unify anatomical segments','REMESH');mod.mode='VOXEL';mod.voxel_size=.0018;mod.use_smooth_shade=True
        bpy.ops.object.modifier_apply(modifier=mod.name)
        sm=obj.modifiers.new('Smooth joined segment seams','SMOOTH');sm.factor=.4;sm.iterations=3;bpy.ops.object.modifier_apply(modifier=sm.name)
        dec=obj.modifiers.new('Web budget','DECIMATE');dec.ratio=min(1,7000/max(1,len(obj.data.polygons)));bpy.ops.object.modifier_apply(modifier=dec.name)
    bm=bmesh.new();bm.from_mesh(obj.data)
    bmesh.ops.remove_doubles(bm,verts=list(bm.verts),dist=.00006)
    bmesh.ops.dissolve_degenerate(bm,edges=list(bm.edges),dist=.00001)
    bmesh.ops.delete(bm,geom=[e for e in bm.edges if not e.link_faces],context='EDGES')
    bmesh.ops.delete(bm,geom=[v for v in bm.verts if not v.link_faces],context='VERTS')
    bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces))
    bm.to_mesh(obj.data);bm.free()
    for p in obj.data.polygons:p.use_smooth=True
    obj.select_set(False)

def build(key,ids,color,union=False):
    verts,faces=read_obj(ids);me=bpy.data.meshes.new('Mesh_'+key);me.from_pydata(verts,[],faces);me.update()
    ob=bpy.data.objects.new('organ__'+key,me);collection.objects.link(ob);ob.data.materials.append(material(key,color))
    clean(ob,union)
    return ob

for key,(ids,color) in spec.items():
    ob=build(key,ids,color,union=key in ('liver','small-intestine'));models.append(ob)
    print('BUILT',key,len(ob.data.vertices),len(ob.data.polygons),flush=True)

# The terminal opening is separated as a teaching region of the source rectum.
rect=next(x for x in models if x.name=='organ__rectum')
bm=bmesh.new();bm.from_mesh(rect.data)
min_z=min(v.co.z for v in bm.verts);cut=min_z+.017
low_faces=[f for f in bm.faces if f.calc_center_median().z<cut]
low_verts=list({v for f in low_faces for v in f.verts});index={v:i for i,v in enumerate(low_verts)}
me=bpy.data.meshes.new('Mesh_anus');me.from_pydata([v.co[:] for v in low_verts],[],[tuple(index[v] for v in f.verts) for f in low_faces]);me.update()
anus=bpy.data.objects.new('organ__anus',me);collection.objects.link(anus);anus.data.materials.append(material('anus',(.53,.20,.23)));models.append(anus)
bmesh.ops.delete(bm,geom=low_faces,context='FACES');bm.to_mesh(rect.data);bm.free();clean(anus);clean(rect)

# The skin shell is cropped to head + torso, with the arms and lower body omitted.
verts,faces=read_obj(['FJ2810']);me=bpy.data.meshes.new('Mesh_torso');me.from_pydata(verts,[],faces);me.update()
torso=bpy.data.objects.new('context__torso',me);collection.objects.link(torso)
bm=bmesh.new();bm.from_mesh(me)
discard=[v for v in bm.verts if v.co.z<.065 or (abs(v.co.x)>.205 and v.co.z<.59)]
bmesh.ops.delete(bm,geom=discard,context='VERTS');bm.to_mesh(me);bm.free()
torso.data.materials.append(material('translucent_body',(.30,.50,.48),.12));clean(torso)

# Every manipulable organ has a central pivot. The home location stays anatomical.
for ob in models:
    bounds=[Vector(c) for c in ob.bound_box];center=sum(bounds,Vector())/8
    for v in ob.data.vertices:v.co-=center
    ob.location=center
    ob['organ_id']=ob.name.split('__')[1];ob['source']='BodyParts3D 4.0 / DBCLS';ob['license']='CC-BY-SA-2.1-JP'
    key=ob['organ_id'];manifest[key]={'home':[round(center.x,5),round(center.z,5),round(-center.y,5)],'dimensions':[round(ob.dimensions.x,5),round(ob.dimensions.z,5),round(ob.dimensions.y,5)],'source_files':spec[key][0] if key in spec else ['FJ2571 (distal teaching region)']}
    # A small position-dependent color variation preserves the source surface geometry.
    attr=ob.data.color_attributes.new(name='Tissue',type='FLOAT_COLOR',domain='CORNER')
    for poly in ob.data.polygons:
        for li in poly.loop_indices:
            pos=ob.data.vertices[ob.data.loops[li].vertex_index].co
            n=noise_vector(pos*230).x
            shade=.94+.06*n
            attr.data[li].color=(shade,shade*.992,shade*.985,1)
    ob.data.color_attributes.active_color=attr

sys.path.insert(0,r'C:\Users\Daniel\.agents\skills\blender-asset-qa\scripts')
import qa_check
# The tongue and upper/lower gums are naturally separate anatomical surfaces.
# Check them independently while retaining the assembled check for transparency.
for ob in models+[torso]:
    qa[ob.name]=qa_check.run(objects=[ob.name],profile='game',uv=False,eps=.00001,tol=.00005)
    if ob.name=='organ__mouth':
        bm=bmesh.new();bm.from_mesh(ob.data);seen=set();components=[]
        for v in bm.verts:
            if v in seen:continue
            stack=[v];seen.add(v);component=[]
            while stack:
                current=stack.pop();component.append(current)
                for edge in current.link_edges:
                    other=edge.other_vert(current)
                    if other not in seen:seen.add(other);stack.append(other)
            if len(component)>20:components.append(component)
        tests=[]
        for i,component in enumerate(components):
            mapping={v:j for j,v in enumerate(component)};faces={f for v in component for f in v.link_faces}
            tempmesh=bpy.data.meshes.new('mouth_component');tempmesh.from_pydata([v.co[:] for v in component],[],[tuple(mapping[v] for v in f.verts) for f in faces]);tempmesh.materials.append(ob.data.materials[0])
            temp=bpy.data.objects.new('mouth_component_'+str(i),tempmesh);collection.objects.link(temp);temp.location=ob.location
            tests.append(qa_check.run(objects=[temp.name],profile='game',uv=False,eps=.00001,tol=.00005));bpy.data.objects.remove(temp,do_unlink=True);bpy.data.meshes.remove(tempmesh)
        bm.free();qa[ob.name]['component_checks']=tests
        qa[ob.name]['accepted_anatomical_separation']='Tongue and upper/lower gums occupy their source positions. They are intentionally separate tissues; each substantial connected surface is checked independently.'
(review/'digestive-geometry-qa.json').write_text(json.dumps(qa,indent=2))
(out/'anatomy.json').write_text(json.dumps(manifest,indent=2))
for ob in bpy.context.selected_objects:ob.select_set(False)
for ob in models+[torso]:ob.select_set(True)
bpy.context.view_layer.objects.active=models[0]
bpy.ops.wm.save_as_mainfile(filepath=str(blend/'digestive.blend'))
bpy.ops.export_scene.gltf(filepath=str(out/'digestive.glb'),export_format='GLB',use_selection=True,export_extras=True,export_animations=False,export_texcoords=False,export_normals=True,export_yup=True,export_materials='EXPORT')
stats={'triangles':sum(len(p.vertices)-2 for o in models+[torso] for p in o.data.polygons),'objects':len(models)+1,'materials':len(bpy.data.materials),'bytes':(out/'digestive.glb').stat().st_size,'organs':manifest}
(review/'digestive-asset-stats.json').write_text(json.dumps(stats,indent=2));print(json.dumps({k:v for k,v in stats.items() if k!='organs'}),flush=True)
