"""Bake a continuous fitted wetsuit mesh and four influence weights per joint.
Run from the game directory in Blender with the Blender Studio CC0
human_base_meshes_bundle.blend v1.4.1 open. Only geometry is evaluated.
"""
import bpy
import math
import numpy as np
import struct
from pathlib import Path

obj = bpy.data.objects['GEO-body_female_realistic']
# Use the smooth subdivision of the base cage. Keep the face set labels for
# assigning the arm and leg influences independently of proximity to the ribs.
obj.modifiers.clear()
mod = obj.modifiers.new('Surface', 'SUBSURF')
mod.levels = 1
deps = bpy.context.evaluated_depsgraph_get()
mesh = obj.evaluated_get(deps).to_mesh()
mesh.calc_loop_triangles()
verts = np.array([v.co[:] for v in mesh.vertices])
normal = np.array([v.normal[:] for v in mesh.vertices])
sets = np.array([f.value for f in mesh.attributes['.sculpt_face_set'].data])
n = len(verts)
edges = np.array([e.vertices[:] for e in mesh.edges])
src = np.concatenate([edges[:,0],edges[:,1]])
dest = np.concatenate([edges[:,1],edges[:,0]])
count = np.bincount(src,minlength=n)
tri = np.array([list(t.vertices)[::-1] for t in mesh.loop_triangles],dtype='<u2')
assert n < 65536 and np.all(count>0)

def avg(a):
    return np.column_stack([np.bincount(src,weights=a[dest,i],minlength=n)/count for i in range(a.shape[1])])

def ease(a,b,x):
    t = np.clip((x-a)/(b-a),0,1)
    return t*t*(3-2*t)

# Surface charts use the continuous distance from the center and shoulder,
# so the material boundaries have no UV discontinuities at flexion points.
region = np.zeros((n,4))
for p in mesh.polygons:
    s = sets[p.index]
    center = np.array(p.center[:])
    arm = s in [9,10,11,12,20,21] or center[2]<1.19 and abs(center[0])>.205
    leg = s in [13,14,15,16,23,24,25,26] or center[2]<.707 and not arm
    face = s in [2,3,4,5,7,8,17,22] and center[2]>1.36
    region[p.vertices[:], 1 if arm else 2 if leg else 3 if face else 0]+=1.
region /= np.maximum(1,region.sum(axis=1))[:,None]
for i in range(3):
    region = .55*region+.45*avg(region)
x,y,z=verts.T.copy()
arm=region[:,1]
leg=region[:,2]
side=(x>0).astype(np.int32)
# Outer silhouette of a lined, full-length neoprene suit. Smooth the cloth
# across the trunk and leave crisp ridges along the ankle and wrist cuffs.
height = z-.439*(np.abs(x)-.337)*arm
garment=ease(.073,.09,z)*ease(1.405,1.384,z)*(1-arm*ease(.887,.861,height))
armHeight=.863
torso=(1-region[:,1])*(1-region[:,2])
for i in range(10):
    delta=avg(verts)-verts
    verts+=delta*(garment*(.102+torso*.29))[:,None]
front=torso*ease(-.045,-.124,y)*ease(1.02,1.15,z)*ease(1.32,1.215,z)
back=torso*ease(.049,.091,y)*ease(.714,.805,z)*ease(.945,.871,z)
verts[:,1] = verts[:,1]*(1-.038*(front+back))
verts[:,1] -= front*.021*ease(.107,.008,np.abs(x))
verts[:,1] += back*.018*ease(.06,.0,np.abs(x))
cuff=(np.exp(-((height-.884)/.006)**2)*arm+np.exp(-((z-.095)/.008)**2)
    +np.exp(-((z-1.382)/.008)**2))
padding=.006+.0037*torso+.005*arm+.003*cuff
# Keep small wrinkles concentrated near mobile joints.
folds=(np.exp(-((z-.48)/.097)**2)+np.exp(-((z-1.04)/.09)**2)*arm
       +np.exp(-((z-.986)/.072)**2)*torso)
padding+=.0019*folds*np.sin(189*z+14*np.sin(x*12)+39*y)
verts+=normal*(garment*padding)[:,None]
# A compact, symmetric four-bone skin. The additional spine joint blends
# the shoulder twist and the flexing pelvis when the rider compresses.
w=np.zeros((n,16))
row=np.arange(n)
w[:,0]=1
trunk=ease(.901,1.181,z)
neck=ease(1.348,1.419,z)*ease(.128,.069,np.abs(x))
w[:,0]=1-ease(.852,1.041,z)
w[:,1]=ease(.852,1.041,z)-trunk
w[:,2]=trunk-neck
w[:,3]=neck
thigh=leg*ease(.864,.756,z)
thigh=np.maximum(thigh,region[:,2]*.15)
tip=ease(.488,.419,z)
foot=ease(.11,.042,z)
w*=(1-thigh[:,None])
w[row,4+side*3]=thigh*(1-tip)
w[row,5+side*3]=thigh*(tip-foot)
w[row,6+side*3]=thigh*foot
# Sweep the rotation gradually around the deltoids, so they stay round even
# with both arms outstretched above shoulder level.
sleeve=arm*ease(1.366,1.214,z-.39*(np.abs(x)-.167))
sleeve=np.maximum(sleeve,arm*.39)
elbow=ease(1.088,1.031,z-.298*(np.abs(x)-.244))
hand=ease(.891,.833,height)
w*=(1-sleeve[:,None])
w[row,10+side*3]=sleeve*(1-elbow)
w[row,11+side*3]=sleeve*(elbow-hand)
w[row,12+side*3]=sleeve*hand
for i in range(5):
    w=w*.55+avg(w)*.45
w = np.clip(w,0,1)
ids = np.argsort(-w,axis=1)[:,:4]
weight=np.take_along_axis(w,ids,axis=1)
weight/=weight.sum(axis=1)[:,None]
weight=np.rint(weight*255.).astype(np.int32)
weight[:,0]+=255-weight.sum(axis=1)
# A little occlusion in creases. Retain the natural shape of the fingers.
curvature=np.sum((avg(verts)-verts)*normal,axis=1)
cavity=np.clip(.923-113*curvature,.57,1)
# The tiny stream fits in the standalone page. Coordinates are signed
# quantized meters, followed by weights, region and occlusion.
out = np.zeros((n,16),dtype=np.uint8)
points=verts[:,[0,2,1]].copy()
points[:,1]-=.85
out[:,:6]=np.rint(points*32000.).astype('<i2').view(np.uint8).reshape(n,6)
out[:,6:10]=ids.astype(np.uint8)
out[:,10:14]=weight.astype(np.uint8)
out[:,14]=np.rint(arm*255.).astype(np.uint8)
out[:,15]=np.rint(cavity*255.).astype(np.uint8)
dst=Path("art/models/tide.bin")
dst.parent.mkdir(exist_ok=True,parents=True)
dst.write_bytes(struct.pack("<4sIII",b'TIDE',n,len(tri)*3,1)+out.tobytes()+tri.tobytes())
print(dst,n,'vertices',len(tri),'triangles',dst.stat().st_size,'bytes')
print('Bone coverage',np.round(w.sum(0)))

