# [RINGKASAN] Pembantu roof_ornaments_3d_parts.py: memisahkan warna gambar motif (cokelat, emas, krem, merah) menjadi masker.
import numpy as np, cv2
from PIL import Image
from scipy import ndimage as ndi

CENT=np.array([[57,26,5],[91,36,7],[249,174,29],[225,125,20],[252,243,222],[182,24,2]],np.float32)
CLS=np.array([0,0,1,1,2,3])   # 0 brown, 1 gold, 2 cream, 3 red

def load_crop(path,pad=2):
    im=np.array(Image.open(path).convert('RGBA'))
    a=im[...,3]
    ys,xs=np.where(a>8)
    y0,y1,x0,x1=max(0,ys.min()-pad),min(a.shape[0],ys.max()+pad+1),max(0,xs.min()-pad),min(a.shape[1],xs.max()+pad+1)
    return im[y0:y1,x0:x1]

def classify(im):
    a=im[...,3]; rgb=im[...,:3].astype(np.float32)
    M=a>128
    d=((rgb[:,:,None,:]-CENT[None,None])**2).sum(-1)
    lab=CLS[d.argmin(-1)].astype(np.uint8)
    lab[~M]=0
    lab=cv2.medianBlur(lab,5)
    for c in (1,2,3):
        m=(lab==c).astype(np.uint8)
        m=cv2.morphologyEx(m,cv2.MORPH_OPEN,cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(3,3)))
        n,l,st,_=cv2.connectedComponentsWithStats(m,connectivity=8)
        keep=np.zeros(n,bool); keep[1:]=st[1:,4]>=70
        lab[(lab==c)&~keep[l]]=0
    lab[~M]=0
    return M,lab

def disk(r):
    r=int(round(r)); k=cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(2*r+1,2*r+1)); return k

def solid_mask(M,lab,rb,rim=None,min_hole=60,min_keep=500,bridge_w=None):
    """Solid = every carved piece (gold/cream/red) fattened by a rim (the old brown outline),
    with gaps narrower than 2*rb closed into bridges. Wide brown areas stay open as holes."""
    rim=rim if rim is not None else rb*0.8
    raised=((lab>0)&M).astype(np.uint8)
    p=int(rb+rim)+4
    rp=np.pad(raised,p)
    S0=cv2.dilate(rp,disk(rim))
    S1=cv2.morphologyEx(S0,cv2.MORPH_CLOSE,disk(rb))
    S=S1[p:-p,p:-p].astype(bool)
    Md=cv2.dilate(M.astype(np.uint8),disk(2)).astype(bool)
    S&=Md
    S=cv2.morphologyEx(S.astype(np.uint8),cv2.MORPH_OPEN,disk(max(1,rb*0.6))).astype(bool)
    bw=int(bridge_w or max(3,1.6*rb))
    from scipy.spatial import cKDTree
    for _ in range(12):
        n,l,st,_=cv2.connectedComponentsWithStats(S.astype(np.uint8),connectivity=4)
        if n<=2: break
        sizes=st[1:,4]; main=1+int(sizes.argmax())
        others=[i for i in range(1,n) if i!=main and st[i,4]>=min_keep]
        if not others: break
        mainpx=np.argwhere(l==main); tree=cKDTree(mainpx)
        S8=S.astype(np.uint8)
        for i in others:
            pts=np.argwhere(l==i)
            if len(pts)>3000: pts=pts[::max(1,len(pts)//3000)]
            dd,ix=tree.query(pts); k=int(dd.argmin())
            p0=pts[k];p1=mainpx[ix[k]]
            cv2.line(S8,(int(p0[1]),int(p0[0])),(int(p1[1]),int(p1[0])),1,bw)
        S=(S8>0)
    n,l,st,_=cv2.connectedComponentsWithStats(S.astype(np.uint8),connectivity=4)
    keep=np.zeros(n,bool); keep[1:]=st[1:,4]>=min_keep
    keep[1+int(st[1:,4].argmax())]=True
    S=keep[l]
    # fill tiny pinholes fully enclosed by solid
    hh=(~S).astype(np.uint8)
    n,l,st,_=cv2.connectedComponentsWithStats(hh,connectivity=4)
    for i in range(1,n):
        if st[i,4]<min_hole:
            S[l==i]=True
    return S,(M&~S)

if __name__=='__main__':
    import sys
    d='/home/claude/proj/Progres Pribadi ornamen/resource/roof/ornament_source/'
    jobs=[('tengah','01_Ornamen_Tengah_Atap(3).png',7),('ujung','02_Ornamen_Ujung_Atap(2).png',5),('depan','Ornamen_Depan_Horizontal.png',4)]
    for name,f,rb in jobs:
        im=load_crop(d+f); M,lab=classify(im)
        S,hole=solid_mask(M,lab,rb)
        n,l,st,_=cv2.connectedComponentsWithStats(S.astype(np.uint8),connectivity=4)
        print(name,im.shape[:2],'rb',rb,'solid frac',S.sum()/M.sum(),'components',n-1,st[1:,4][:5])
        vis=np.full(S.shape+(3,),(110,150,200),np.uint8)
        vis[S]=(235,232,222); vis[S&(lab==1)]=(228,178,44); vis[S&(lab==3)]=(200,60,30)
        Image.fromarray(vis).save(f'/home/claude/work/m_{name}.png')
