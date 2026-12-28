"""Plain-text WildArk reading edition. Run with Python 3.10+ from any folder."""
from pathlib import Path
import json, re
ROOT = Path(__file__).resolve().parent
prefs = {'guide':'管理员已同行','astra':'已解锁 Astra','east':'读完四匣且花开过','whale':'看过云鲸','supper':'签收过夜班饭','repair':'修过站台','relay':'北岸已回电','wind':'南风塔已启动','wet':'街上下过雨','home':'有合用的住宅'}
def parse(name):
    result={}
    for raw in (ROOT/name).read_text().strip().split('\n\n'):
        title,*lines=raw.splitlines()
        assert title.startswith('# ')
        key,*head=title[2:].split('|')
        assert key not in result and re.fullmatch('[a-z]+',key)
        assert len(head)==(3 if name=='LastRun.wa' else 2)
        items=[]
        for line in lines:
            cond=''
            if line.startswith('?'):
                cond,line=line[1:].split(' ',1)
            if line.startswith('>'):
                label,target,flag=line[1:].split('|')
                items.append([cond,'>',label,target,flag])
            elif line.startswith('!'):
                items.append([cond,'!',line[1:]])
            elif '｜' in line:
                speaker,text=line.split('｜',1)
                items.append([cond,speaker,text])
            else:
                items.append([cond,'',line])
        result[key]={'head':head,'lines':items}
    return result
main=parse('LastRun.wa')
side=parse('Byways.wa')
def check():
    assert (len(main),len(side)) == (30,16)
    assert all(sum(l[1]=="!" for l in s["lines"])==1 for s in side.values())
    flags=set(prefs)
    for scene in main.values():
        for item in scene['lines']:
            if item[1]=='>':
                assert item[3] in main
                flags.add(item[4])
    for scene in list(main.values())+list(side.values()):
        for cond,kind,*rest in scene['lines']:
            assert kind not in {"你","PRISM"}
            assert not cond or cond.lstrip('!') in flags
    for start in (set(),set(prefs),{'guide'}, {'astra','home'}):
        reached=set()
        def go(k,active,visited):
            reached.add(k)
            if k in visited:
                assert k=='run' and 'again' in active
                return
            rows=[l for l in main[k]['lines'] if not l[0] or (l[0].lstrip('!') in active) != l[0].startswith('!')]
            choices=[r for r in rows if r[1]=='>']
            assert bool(choices)==(k!='end')
            assert any(r[1] not in ('>','!') for r in rows)
            assert all(r[1]!='管理员' or 'guide' in active for r in rows)
            if k=='end':
                assert any(r[1]=='票根' and '阿米娅' in r[2] for r in rows)
                assert any(r[1]=='阿米娅' for r in rows)
            if k=='last':
                assert sum(x in active for x in ('step','wait','slope'))==1
                assert not ('latebox' in active and 'wait' in active)
            if k=='late':
                assert {r[3] for r in choices}=={'roof'}|({'radio'} if 'guide' in active else set())|({'star'} if 'astra' in active else set())
            if k=='bell':assert ('home' in [r[3] for r in choices])==('home' in active)
            for _,_,_,target,flag in choices:
                go(target,active|{flag},visited|{k})
        go('pro',start,set())
        assert 'end' in reached
        if start==set(prefs):assert reached==set(main)
    print(len(main),'main scenes,',len(side),'byways, graph OK')
if __name__=='__main__':
    check()
