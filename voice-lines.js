// What the announcer says: language (cmn Mandarin, yue Cantonese, en English) > character > line.
// VOICE_CLIPS lists recorded sets such as 'cmn-host': files voice/cmn-host-self.mp3 and so on. Without a recording the phone's own voice reads the line.
window.VOICE_CLIPS = [];
window.VOICE_LINES = (() => {
  const keys = 'start self ron limit draw penalty banker breaker leader wealth mission final fortune0 fortune1 fortune2 fortune3 fortune4 fortune5'.split(' ');
  const set = text => Object.fromEntries(text.split('|').map((line, i) => [keys[i], line]));
  return {
    cmn: {
      host: set('各位准备好了吗？开局！|自摸！太漂亮了！|胡了！有人放炮啦！|爆牌！全场沸腾！|流局！再来一把！|哎呀，罚分！|连庄！根本停不下来！|破庄英雄出现了！|第一名换人啦！|财神到！这一局特别旺！|秘密任务来了，不要给别人看哦！|比赛结束！恭喜今天的大赢家！|今天先喝茶，慢慢来！|平平安安，稳稳打！|小吉！会有好牌的！|中吉！手气不错哦！|大吉！今天就看你了！|天胡运势！太夸张了！'),
      uncle: set('坐好坐好，开打咯！|自己摸到，不用谢人！|多谢老板，送得漂亮！|哇，这一把够买一个月的菜！|打到没牌，白忙一场。|乱来，罚钱罚钱！|又是他坐庄，椅子要冒烟啦。|终于有人把庄家拉下来了！|哎哟，换人威风咯。|财神来串门，快点胡！|偷偷看，别笑出声！|好啦好啦，赢的人请吃宵夜！|今天适合看别人打。|普普通通，也是福气。|小小运气，够用就好。|不错不错，可以坐久一点。|今天这么旺，记得请客！|这种运气，叔叔我一辈子没见过！'),
      master: set('静心，开局。|自摸。水到渠成。|胡牌。对手松了一手。|爆牌。厚积薄发。|流局。胜负不必急于一时。|罚分。规矩不可废。|连庄。势不可挡。|破庄。时机恰到好处。|名次已变，且看后势。|财神到。机会来了，把握住。|任务在此，心中有数即可。|终局。胜不骄，败不馁。|今日宜守。|平稳即是好运。|小有所得。|顺势而为。|气势正盛，放手去打。|天时已至。'),
    },
    yue: {
      host: set('大家準備好未呀？開枱！|自摸！好靚呀！|食糊！有人出銃喇！|爆棚！全場起立！|流局！再嚟過！|哎呀，罰分！|連莊！停唔到手呀！|破莊英雄出現喇！|第一名換人喇！|財神到！呢一鋪特別旺！|秘密任務嚟喇，唔好畀人睇到呀！|打完喇！恭喜今日嘅大贏家！|今日飲茶先，慢慢嚟！|平平安安，穩陣打！|小吉！會有好牌㗎！|中吉！手氣唔錯喎！|大吉！今日就睇你喇！|天糊運勢！太誇張喇！'),
      uncle: set('坐定定，開枱喇喂！|自己摸返嚟，唔使多謝人！|多謝老細，送得好靚！|嘩，呢鋪夠買成個月餸！|打到冇牌，白做一場。|亂嚟，罰錢罰錢！|又係佢做莊，張凳都出煙喇。|終於有人拉個莊家落嚟喇！|哎呀，換人威喇。|財神嚟串門，快啲食糊！|偷偷睇，唔好笑出聲！|好喇好喇，贏嗰個請食宵夜！|今日啱睇人打。|普普通通，都係福氣。|少少運氣，夠用就得。|唔錯唔錯，可以坐耐啲。|今日咁旺，記得請客呀！|咁嘅運氣，阿叔一世未見過！'),
      master: set('靜心，開局。|自摸。水到渠成。|食糊。對手鬆咗一手。|爆棚。厚積薄發。|流局。勝負唔使急。|罰分。規矩要守。|連莊。勢不可擋。|破莊。時機啱啱好。|名次變咗，再睇落去。|財神到。機會嚟喇，捉緊佢。|任務喺度，心中有數就得。|終局。贏咗唔好驕，輸咗唔使灰。|今日宜守。|平穩就係好運。|小有所得。|順勢而行。|氣勢正盛，放手去打。|天時已到。'),
    },
    en: {
      host: set("Is everybody ready? Let's play!|Self-draw! What a beauty!|That's a win! Somebody dealt it in!|Limit hand! The crowd goes wild!|It's a draw! Go again!|Oh no, a penalty!|Still the dealer! Unstoppable!|We have a streak breaker!|We have a new leader!|The god of wealth is here! This round is special!|Secret missions! Don't let anyone see!|That's the match! Congratulations to our winner!|Tea first today. Take it slow!|Steady as she goes!|A little luck is coming!|Good luck today!|Great luck! This is your day!|Epic luck! Unbelievable!"),
      uncle: set("Sit down, sit down. We're starting!|Drew it myself. No thank you needed!|Thank you, boss. Lovely delivery!|Wow, that one pays for a month of groceries!|No tiles left. All that work for nothing.|Naughty! Pay the fine!|Dealer again? That chair is smoking.|Finally, somebody pulled the dealer down!|Oh, look who is showing off now.|The god of wealth is visiting. Win quickly!|Have a peek, and don't giggle!|All right, all right. Winner buys supper!|A good day to watch other people play.|Ordinary is also a blessing.|Small luck. Good enough!|Not bad. You can stay a bit longer.|So lucky today. Remember to treat us!|Your uncle has never seen luck like this!"),
      master: set("Breathe. We begin.|Self-draw. Water finds its way.|A win. One loose tile was enough.|Limit hand. Patience, rewarded.|A draw. There is no hurry.|A penalty. Rules are rules.|The dealer holds. Hard to stop.|The streak is broken. Perfect timing.|The lead has changed. Keep watching.|The god of wealth is here. Seize the moment.|Your mission. Keep it to yourself.|The end. Win with grace, lose with grace.|Today, defend.|Steady is lucky.|Small gains today.|Go with the flow.|Your energy is strong. Play freely.|The heavens are with you."),
    },
  };
})();
