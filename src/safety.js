// Safety words are checked with plain rules, not the AI model. A burning smell or
// "do not call me" must never depend on a model getting it right.
const URGENT = /burn(ing|t)|smok(e|ing)|spark|on fire|caught fire|electric shock|gas (leak|smell)|smell of gas|jal(ne|i|a|ti)? ?(ki|hui)? ?(badb|smell|boo)|dhu(a|w)a?n|chingari|current (lag|maar|aa)|aag lag|जलने|जल रहा|धुआं|धुआँ|चिंगारी|करंट|आग/i;
const DO_NOT_CALL = /(do not|don'?t|never|stop) (ever )?call(ing)?|remove my number|(call|phone|फोन|कॉल) (mat|na|मत|ना) (kar|कर)|(dobara|phir se) (call|phone) mat|mat karna (call|phone)/i;

export const isUrgent = (text) => URGENT.test(text);
export const isDoNotCall = (text) => DO_NOT_CALL.test(text);

export const URGENT_ADVICE = {
  en: 'Please stop using the appliance. If it is safe to reach, switch it off at the wall and unplug it. If you see fire or heavy smoke, leave the room and call 112. A person from our team will handle this now.',
  hi: 'Kripya appliance ka istemal band karein. Agar surakshit ho to switch band karke plug nikaal dein. Aag ya zyada dhuan dikhe to kamre se bahar jaakar 112 par call karein. Hamari team ka vyakti ise abhi dekhega.',
};
