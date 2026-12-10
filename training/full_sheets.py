import json, sys, os, numpy as np, cv2
sys.path.insert(0, os.path.dirname(__file__))
from review_tools import COL, SHORT
def draw_full(path, anns, size=330):
    img=cv2.imread(path); H,W=img.shape[:2]; ov=img.copy()
    for a in anns:
        for p in a['segmentation']:
            if len(p)>=6: cv2.fillPoly(ov,[np.round(np.array(p).reshape(-1,2)).astype(np.int32)],COL[a['category_id']])
    out=cv2.addWeighted(img,0.6,ov,0.4,0)
    s=size/max(H,W); out=cv2.resize(out,(int(W*s),int(H*s)))
    # grid every 25% so missing damage can be given as a box
    h,w=out.shape[:2]
    for k in (1,2,3):
        cv2.line(out,(w*k//4,0),(w*k//4,h),(255,255,255),1); cv2.line(out,(0,h*k//4),(w,h*k//4),(255,255,255),1)
    t=np.full((size+30,size,3),255,np.uint8); t[:h,:w]=out
    return t
def make(root, split, out_dir, per=20, cols=5):
    g=json.load(open(f'{root}/{split}/_annotations.coco.json'))
    by={}; [by.setdefault(a['image_id'],[]).append(a) for a in g['annotations']]
    ims=sorted(g['images'],key=lambda i:i['file_name']); os.makedirs(out_dir,exist_ok=True); index=[]
    for b in range(0,len(ims),per):
        tiles=[]
        for k,im in enumerate(ims[b:b+per]):
            n=b+k; t=draw_full(f"{root}/{split}/{im['file_name']}",by.get(im['id'],[]))
            cv2.putText(t,f"{split[0]}{n} {im['file_name'][:30]}",(3,345),cv2.FONT_HERSHEY_SIMPLEX,0.38,(0,0,0),1,cv2.LINE_AA)
            tiles.append(cv2.copyMakeBorder(t,2,2,2,2,cv2.BORDER_CONSTANT,value=(180,180,180))); index.append((f"{split[0]}{n}",im['id'],im['file_name']))
        while len(tiles)%cols: tiles.append(np.full_like(tiles[0],255))
        cv2.imwrite(f"{out_dir}/{split}_{b//per:02d}.jpg",np.vstack([np.hstack(tiles[i:i+cols]) for i in range(0,len(tiles),cols)]),[cv2.IMWRITE_JPEG_QUALITY,85])
    return index
if __name__=="__main__":
    root,out=sys.argv[1],sys.argv[2]; allidx=[]
    for s in ('train','valid','test'): allidx+=make(root,s,out)
    json.dump(allidx,open(f'{out}/index.json','w')); print(len(allidx),'photos', len(os.listdir(out))-1,'sheets')
