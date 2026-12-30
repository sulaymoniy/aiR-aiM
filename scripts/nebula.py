# Makes src/web/nebula.webp: python scripts/nebula.py src/web/nebula.webp (needs numpy and pillow)
# Original nebula: warped noise cut into flat bands, with thin ink and glow lines between them.
import sys, numpy as np
from PIL import Image, ImageFilter
W,H=1600,1000; w,h=2400,1500
rng=np.random.default_rng(11)
def noise(n,x,y):
    g=rng.random((n+3,n*2+3)); X=x*n; Y=y*n
    xi=np.clip(X.astype(int),0,n*2+1); yi=np.clip(Y.astype(int),0,n+1); fx=X-xi; fy=Y-yi
    fx=fx*fx*fx*(fx*(fx*6-15)+10); fy=fy*fy*fy*(fy*(fy*6-15)+10)
    return (g[yi,xi]*(1-fx)+g[yi,xi+1]*fx)*(1-fy)+(g[yi+1,xi]*(1-fx)+g[yi+1,xi+1]*fx)*fy
yy,xx=np.mgrid[0:h,0:w].astype(float); x=xx/h; y=yy/h
def cl(a): return np.clip(a,0,1.7)
a=noise(3,x,y); b=noise(3,x,y)
x2=cl(x+(a-.5)*.75); y2=np.clip(y+(b-.5)*.75,0,1)
c=noise(6,x2,y2); d=noise(6,x2,y2)
x3=cl(x2+(c-.5)*.28); y3=np.clip(y2+(d-.5)*.28,0,1)
f=.62*noise(4,x3,y3)+.38*noise(9,x3,y3)
f=(f-f.min())/(f.max()-f.min())
pal=np.array([[22,10,44],[42,18,84],[66,26,118],[96,36,150],[126,46,172],[92,58,186],[150,62,192],[178,86,208],[118,92,214]],float)
q=np.quantile(f,np.linspace(0,1,len(pal)+1)[1:-1]); band=np.digitize(f,q)
img=pal[band]
img*= (.9+.2*noise(12,x,y))[...,None]
def edge(m):
    e=np.zeros(m.shape,bool); e[:,1:]|=m[:,1:]!=m[:,:-1]; e[1:]|=m[1:]!=m[:-1]; return e
ink=np.asarray(Image.fromarray((edge(band)*255).astype('uint8')).filter(ImageFilter.MaxFilter(3)),float)/255
glow=np.digitize(f,(q[1:]+q[:-1])/2); gl=np.asarray(Image.fromarray((edge(glow)*255).astype('uint8')).filter(ImageFilter.GaussianBlur(.8)),float)/255
img=img*(1-.62*ink[...,None])
mask=np.clip(noise(5,x,y)*2-.8,0,1)
img+=(gl*mask*1.5)[...,None]*np.array([130,190,235])
im=Image.fromarray(np.clip(img,0,255).astype('uint8')).resize((W,H),Image.LANCZOS)
im.save(sys.argv[1],quality=68,method=6)
