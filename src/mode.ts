/** True on the family's groceries page (groceries/index.html), false in LifeLine itself. */
export const familyPage = typeof document !== 'undefined' && document.documentElement.dataset.app === 'groceries';
