"""Keyboard, menu and persistence checks for the offline R36 release."""

def visit(page,area,start,tap,wait,click,move,pos,save,shot):
    start('east')
    page.set_default_timeout(65000)
    loc=page.locator
    book=lambda k:click('[data-book='+k+']')
    cue=loc('.wa-field-cue')
    title=cue.locator(':scope > :first-child')
    def what():return title.inner_text() if cue.is_visible() else ''
    def pick(label):
        for _ in range(14):
            print('option',what())
            if label in what():return True
            tap('ArrowRight')
        return False
    if area=='home':
        for _ in range(6):
            if '进入松风小屋' in what():break
            move([['WD',6],['',5]])
            print(what())
        assert '进入松风小屋' in what()
        tap('f')
        wait(60)
        print('inside',what(),pos())
        move([['WD',11],['',6],['SD',6],['',5]])
        # Match the avatar to the aisle on either side of the rug.
        # Slow software GL changes the distance travelled in a fixed frame count.
        for _ in range(7):
            x,z=pos()
            if x<65.95:move([['WD',3],['',5]])
            elif z<32.84:move([['SD',3],['',5]])
            else:break
        print('room',what(),x,z)
        wait(8)
        tap('o')
        print('opened?',loc('[data-book=open]').count())
        book('open')
        print(loc('.wa-house-book').inner_text())
        shot('book36')
        book('ask-supper')
        book('cancel')
        h=save()['homestead']
        assert not h.get('neighbors')
        book('ask-supper')
        book('send-supper')
        assert save()['homestead']['cargo']['grain']==h['cargo']['grain']-2
        book('resume')
        print('sent')
        assert pick('麦粥')
        tap('f')
        print(what(),save()['homestead']['neighbors'])
        shot('meal36',True)
        if '起身' in what():tap('f')
        move([['WA',11],['',5],['W',4],['',5]])
        for _ in range(8):
            x,z=pos()
            if z>31.42:move([['WA',4],['',5]])
            elif x<66.48:move([['WD',3],['',5]])
            else:break
        print('near bed',what(),x,z)
        assert pick('上床睡眠')
        tap('f')
        print(what())
        shot('sleep36',True)
        page.wait_for_function("document.body.innerText.includes('睡足了')",timeout=170000)
        print('rested',save()['homestead']['neighbors'])
        n=save()['homestead']['neighbors']
        assert n['sleeps']==n['breakfasts']==1 and n['rested']>900 and n['fed']>0
        assert save()['homestead']['cargo']['grain']==h['cargo']['grain']-3
        def receipt():
            page.wait_for_function("document.querySelector('.wa-field-shortcut').textContent.includes('待签收')",timeout=155000)
            tap('o')
            book('open')
            book('collect')
        receipt()
        assert save()['homestead']['neighbors']['supper']==1
        book('ask-repair')
        book('send-repair')
        sent=save()['homestead']
        assert sent['neighbors']['ticket']['kind']=='repair'
        assert sent['ledger']['transfers']['roadBrick']==sent['ledger']['transfers']['fe']==1
        assert sent['cargo']['metal']==h['cargo']['metal'] and sent['cargo']['brick']==h['cargo']['brick']
        print('reload in transit',sent['neighbors'])
        page.reload()
        start('continue')
        assert save()['homestead']['neighbors']['ticket']==sent['neighbors']['ticket']
        receipt()
        end=save()['homestead']
        assert end['neighbors']['repair']==end['neighbors']['supper']==1 and 'ticket' not in end['neighbors']
        assert end['stops'][1]['restored'] and end['ledger']['transfers']==sent['ledger']['transfers']
        print('receipts',end['neighbors'])
        shot('receipts36')
        page.reload()
        start('east')
        assert save()['homestead']['neighbors']['repair']==1
        print('reload after receipts OK')
    elif area in ('street','after'):
        x,z=pos()
        for i in range(20):
            if '交谈' in what():break
            if x<69 and z>24:keys,n='W',max(5,int((z-23)*3.7))
            elif x<105:keys,n='WD',max(4,min(70,int((105-x)*2.7)))
            elif z<25:keys,n='SD',5
            else:keys,n='WD',3
            move([[keys,n],['',5]])
            x,z=pos()
            print(what())
        assert '交谈' in what()
        shot('works36' if area=='after' else 'residents36',True)
        tap('f')
        loc('.wa-house-book .speaking').wait_for()
        if area=='after':
            assert '供餐台开张' in loc('.wa-house-book').inner_text()
            assert '踏板已铺好' in loc('.wa-house-book').inner_text()
            book('redeem')
            n=save()['homestead']['neighbors']
            assert n['redeemed']==1 and n['fed']>0 and n['repair']==n['supper']==1
            print('redeem from street',n)
            shot('bread36')
        else:shot('talk36')
    else:
        tap('o')
        book('open')
        book('full')
        click('.st-bottom [data-st=room]')
        shot('preview36')
        tap('Escape')
        tap('Escape')
        if page.evaluate("!!localStorage['wildark.recovery.v1.meta']"):
            assert not save().get('homestead',{}).get('studios')
        tap('o')
        book('open')
        book('full')
        print(loc('.st-bottom').inner_text())
        click('.st-bottom [data-st=site]')
        print(loc('.st-bottom').inner_text())
        click('.st-bottom [data-st=build]')
        h=save()['homestead']
        assert len(h['studios'])==1 and h['cargo']['wood']==4 and h['cargo']['metal']==2 and h['cargo']['brick']==1
        print('built',h['studios'][0]['at'],h['cargo'])
        tap('Escape')
        shot('built36',True)
