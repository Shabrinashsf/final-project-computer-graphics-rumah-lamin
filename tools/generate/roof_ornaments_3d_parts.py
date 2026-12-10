#!/usr/bin/env python3
# [RINGKASAN] ASET: empat ornamen atap 3D berongga dari gambar motif: area cokelat jadi lubang tembus, area emas/krem/merah jadi relief.
# Konsep: marching cubes dari fungsi implisit bertepi bulat, lalu decimation.
"""Generate the four solid, double-sided, openwork 3D ornament parts (parts/atap/ornamen_3d_*.glb)
from the 2D motif sources in resource/roof/ornament_source/.

Method: brown areas of the artwork become through-holes (thin outlines are kept as bridges);
gold/cream/red areas become carved relief on BOTH faces; the solid is meshed with marching cubes
from a rounded-edge implicit function, decimated, and painted white/yellow via a planar texture."""
import numpy as np, cv2, trimesh, json
from PIL import Image
from scipy import ndimage as ndi
from skimage import measure
import fast_simplification as fs
from trimesh.visual import TextureVisuals
from trimesh.visual.material import PBRMaterial
import sys, pathlib
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from ornament3d_masks import load_crop, classify, solid_mask, disk

ROOT=pathlib.Path(__file__).resolve().parents[2]
SRC=str(ROOT/'resource'/'roof'/'ornament_source')+'/'
OUT=str(ROOT/'parts'/'atap')+'/'
TEXDIR=pathlib.Path(__import__('tempfile').gettempdir())

PAL=np.array([[214,207,193],[228,178,44],[243,240,230],[198,134,32]],np.float32)  # base, gold->yellow, cream->white, red->ochre

def sdf2d(mask,sig):
    m=mask.astype(np.uint8)
    s=cv2.distanceTransform(m,cv2.DIST_L2,5)-cv2.distanceTransform(1-m,cv2.DIST_L2,5)
    return cv2.GaussianBlur(s,(0,0),sig)

def make_texture(lab,S,M,name,U=1):
    H,W=lab.shape
    # extend class labels outward so wall pixels never sample undefined colour
    valid=M|S
    idx=ndi.distance_transform_edt(~valid,return_distances=False,return_indices=True)
    labx=lab[idx[0],idx[1]]
    prob=np.stack([cv2.GaussianBlur((labx==c).astype(np.float32),(0,0),1.0) for c in range(4)],-1)
    prob=cv2.resize(prob,(W*U,H*U),interpolation=cv2.INTER_CUBIC)
    prob=np.clip(prob,0,None)**3; prob/=prob.sum(-1,keepdims=True)+1e-6
    tex=(prob[...,None]*PAL[None,None]).sum(2)
    rng=np.random.default_rng(7)
    n=cv2.GaussianBlur(rng.standard_normal((H*U,W*U)).astype(np.float32),(0,0),1.2)
    gr=cv2.GaussianBlur(rng.standard_normal((H*U,W*U)).astype(np.float32),(0,0),sigmaX=8,sigmaY=0.8)
    tex*=(1+0.025*n/n.std()+0.03*gr/gr.std())[...,None]
    p=str(TEXDIR/f'tex_{name}.jpg')
    Image.fromarray(np.clip(tex,0,255).astype(np.uint8)).save(p,quality=92)
    return Image.open(p)

def build(name,png,width_m,rb,T0,Hr,rround,step,target_faces,clear_boxes=(),mirror=False,out=None):
    im=load_crop(SRC+png)
    H,W=im.shape[:2]
    pm=width_m/W
    M,lab=classify(im)
    for (x0,y0,x1,y1) in clear_boxes:
        M[y0:y1,x0:x1]=False; lab[y0:y1,x0:x1]=0
    S,hole=solid_mask(M,lab,rb)
    print(name,'px',W,H,'px_m',round(pm*1000,2),'mm; holes frac',round(hole.sum()/max(1,M.sum()),3))
    sd=sdf2d(S,1.3)*pm                               # metres, + inside
    wl={1:1.0,2:0.6,3:0.35}
    rel=np.zeros(S.shape,np.float32)
    for c,f in wl.items():
        rel+=f*cv2.GaussianBlur(((lab==c)&S).astype(np.float32),(0,0),2.0)
    rel=np.clip(rel,0,1)*Hr
    hz=T0/2+rel
    # sampling grid
    s=step
    xs=np.arange(0,W,s); ys=np.arange(H-1,-1,-s)       # rows from bottom to top
    sdg=sd[np.ix_(ys,xs)]; hzg=hz[np.ix_(ys,xs)]
    zmax=T0/2+Hr+0.03
    dz=0.004
    zs=np.arange(-zmax,zmax+dz*0.5,dz)
    # volume [x,y,z]
    da=-sdg.T[:,:,None]                              # outside positive
    db=np.abs(zs)[None,None,:]-hzg.T[:,:,None]
    r=rround
    u=np.maximum(r+da,0); v=np.maximum(r+db,0)
    f=np.minimum(-r,np.maximum(da,db))+np.sqrt(u*u+v*v)
    f=np.pad(f,1,constant_values=1.0)
    verts,faces,normals,_=measure.marching_cubes(f.astype(np.float32),0.0,spacing=(s*pm,s*pm,dz))
    verts-= np.array([s*pm,s*pm,dz])               # remove pad offset
    X=verts[:,0]-W/2*pm; Y=verts[:,1]; Z=verts[:,2]-zmax
    # note: x index 0 corresponds to pixel 0, y index 0 to bottom row
    V=np.stack([X,Y,Z],1)
    print(' marching cubes',len(V),'verts',len(faces),'faces')
    if len(faces)>target_faces:
        ratio=1-target_faces/len(faces)
        V2,F2=fs.simplify(V.astype(np.float32),faces.astype(np.int32),target_reduction=ratio,agg=5)
        V,faces=np.asarray(V2,np.float64),np.asarray(F2)
    mesh=trimesh.Trimesh(V,faces,process=False)
    mesh.merge_vertices(); mesh.remove_unreferenced_vertices()
    parts=mesh.split(only_watertight=False)
    big=max(parts,key=lambda p:len(p.faces))
    mesh=trimesh.util.concatenate([p for p in parts if len(p.faces)>=200]) if len(parts)>1 else mesh
    mesh.merge_vertices()
    if mirror:
        V=mesh.vertices.copy(); V[:,0]*=-1
        mesh=trimesh.Trimesh(V,mesh.faces[:,::-1],process=False)
    trimesh.repair.fix_normals(mesh)
    print(' final',len(mesh.vertices),'verts',len(mesh.faces),'faces watertight',mesh.is_watertight,'bodies',len(mesh.split(only_watertight=False)),'volume',round(mesh.volume,4))
    # planar UVs (texture is the un-mirrored source; mirrored mesh uses flipped u)
    xpx=(mesh.vertices[:,0]*(-1 if mirror else 1))/pm+W/2
    u_=xpx/(W-1); v_=mesh.vertices[:,1]/pm/(H-1)
    uv=np.stack([u_,v_],1)
    timg=make_texture(lab,S,M,name)
    mat=PBRMaterial(baseColorTexture=timg,roughnessFactor=0.78,metallicFactor=0.0,name=name+'_cat_putih_kuning')
    mesh.visual=TextureVisuals(uv=uv,material=mat)
    return mesh,dict(W=W,H=H,pm=pm,width=width_m,height=H*pm,thick=2*(T0/2+Hr))


def export(scene,path):
    scene.export(path,include_normals=True)

def run_all():
    # Ujung kiri; kanan = cermin (sumber 02b adalah cermin piksel-persis dari 02).
    boxes=[(360,165,508,225)]          # goresan krem melayang (artefak gambar sumber)
    mT,_=build('Ornamen_Tengah_Atap','01_Ornamen_Tengah_Atap(3).png',7.80,7,0.05,0.015,0.010,2,80000)
    sc=trimesh.Scene(); sc.add_geometry(mT,node_name='Ornamen_Tengah_Atap',geom_name='Ornamen_Tengah_Atap')
    export(sc,OUT+'ornamen_3d_tengah.glb')
    mL,_=build('Ornamen_Ujung_Kiri','02_Ornamen_Ujung_Atap(2).png',4.40,5,0.05,0.015,0.010,2,60000,clear_boxes=boxes)
    sc=trimesh.Scene(); sc.add_geometry(mL,node_name='Ornamen_Ujung_Kiri',geom_name='Ornamen_Ujung_Kiri')
    export(sc,OUT+'ornamen_3d_ujung_kiri.glb')
    V=mL.vertices.copy(); V[:,0]*=-1
    mR=trimesh.Trimesh(V,mL.faces[:,::-1],process=False)
    mR.visual=TextureVisuals(uv=np.array(mL.visual.uv).copy(),material=mL.visual.material)
    sc=trimesh.Scene(); sc.add_geometry(mR,node_name='Ornamen_Ujung_Kanan',geom_name='Ornamen_Ujung_Kanan')
    export(sc,OUT+'ornamen_3d_ujung_kanan.glb')
    modw=15.70/3
    mP,_=build('Ornamen_Depan_Horizontal','Ornamen_Depan_Horizontal.png',modw,6,0.04,0.010,0.008,2,50000)
    sc=trimesh.Scene()
    for k,dx in enumerate((-modw,0.0,modw)):
        T=np.eye(4); T[0,3]=dx
        sc.add_geometry(mP,node_name=f'Ornamen_Depan_Modul_{k+1}',geom_name='Ornamen_Depan_Modul',transform=T)
    export(sc,OUT+'ornamen_3d_depan_horizontal.glb')

if __name__=='__main__':
    run_all()
