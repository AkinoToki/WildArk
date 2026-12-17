// Keep these keyed to confirmed reaction logs. A clue is one possible
// experiment, while the observation applies to every way of unlocking it.
export const experiments = [
  ['thermal_updraft','草海热流','晴天点燃草地，升起的只有火星吗？','在草火上方展开滑翔翼，热气流会托你升空。'],
  ['steam_lift','踏雾而行','雨后的湿地，遇到熔燃会怎样？','湿地或水面受热，蒸汽能短暂托起滑翔翼。'],
  ['bio_regrow_scorched','焦土新芽','试着用生息唤醒一片烧黑的草坡。','生息能让焦土复绿，雨后草芽长得更快。'],
  ['cryo_water_bridge','湖面落脚点','把凝霜落在脚下的湖面上。','浮冰可以落脚，与冰块共用三个构筑位。'],
  ['bio_jam_windmill','风中静止','风还在吹，藤蔓能让叶片停下吗？','生息会卡停风车，熔燃能烧断缠绕的藤蔓。'],
  ['bio_spring_tether','双重锚点','用高阶生息依次瞄准两件重物。','藤索连接两件物体，拉开后会将它们拉回。'],
  ['kinetic_stasis_golf','定影蓄能','对一颗可推动的巨石施放高阶重力。','定影期间挥杖蓄能，最后一击决定发射方向。'],
  ['brittle_rock_shatter','裂谷破壁','让蓄满动能的巨石撞上靶场岩墙。','爆炸或强冲击能破岩，先降温更容易撞碎。'],
  ['cryo_shatter','碎冰一击','冻住敌人后，再试一次近身杖击。','物理冲击击碎冰层，造成 2.5 倍真实伤害。'],
  ['repulsion_reflect_bullet','原路奉还','在炮弹飞来的路径上放一块斥力弹板。','弹板能改变炮弹的飞行方向，并让它加速。'],
  ['volatile_chain_blast','危险火种','活性源石簇能留住一缕火苗吗？','源石簇受热后延迟爆炸，及时凝霜可阻止。'],
  ['astra_overload','奇点过载','Astra 的奇点能吞下活性源石簇吗？','源石簇坠入奇点核心，反伤并削减稳态。'],
] as const;
