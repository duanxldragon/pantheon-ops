from PIL import Image, ImageChops
import json, os
root=os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..', '..'))
pre_m=json.load(open(os.path.join(root,'.harness/evidence/2026-12-16-ops-design-system-phase7/phase7-shots-manifest.json'),encoding='utf-8'))
post_m=json.load(open(os.path.join(root,'.harness/evidence/2026-12-17-ops-ui-regression/screenshots/manifest.json'),encoding='utf-8'))
map_pre={'cmdb-resource-list':'ops-cmdb-host-list','service-catalog':'ops-service-catalog','deploy-template':'ops-deploy-template','deploy-execution':'ops-deploy-task-detail','k8s-workload':'ops-k8s-workload','observability-center':'ops-observability-dashboard'}
rows=[]
for s in pre_m['shots']:
    if s['width']!=1440 or s['height']!=900: continue
    post_page=map_pre.get(s['page'])
    if not post_page: continue
    post_file=[r for r in post_m['records'] if r['page']==post_page and r['state']=='normal' and r['mode']==s['mode'] and r['viewport']=='1440x900']
    if not post_file: continue
    pre_path=os.path.join(root,'.harness/evidence/2026-12-16-ops-design-system-phase7/screenshots',s['file'])
    post_path=os.path.join(root,'.harness/evidence/2026-12-17-ops-ui-regression/screenshots',post_file[0]['file'])
    im1=Image.open(pre_path).convert('RGB'); im2=Image.open(post_path).convert('RGB')
    diff=ImageChops.difference(im1,im2)
    hist=diff.convert('L').histogram()
    total=im1.size[0]*im1.size[1]
    changed=sum(hist[12:])
    rows.append((s['page'],s['mode'],round(100*changed/total,2),round(100*sum(i*c for i,c in enumerate(hist))/(255*total),2),post_file[0]['route']))
for r in rows: print(r)
print('pairs',len(rows))
