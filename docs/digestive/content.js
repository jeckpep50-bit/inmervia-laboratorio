export const ORGANS = [
  {
    id: 'mouth',
    name: 'Mouth',
    color: '#c87875',
    function: 'Teeth break food into small pieces. Saliva starts digestion.',
    location: 'At the beginning of the digestive tract.',
    hint: 'Look in the head. This is where you chew.',
    kind: 'Food pathway',
  },
  {
    id: 'esophagus',
    name: 'Esophagus',
    color: '#b97576',
    function: 'Muscles push food down to the stomach.',
    location: 'A tube from the throat to the stomach.',
    hint: 'Find the long tube above the stomach.',
    kind: 'Food pathway',
  },
  {
    id: 'stomach',
    name: 'Stomach',
    color: '#d68a87',
    function: 'It mixes food with acid and digestive juices.',
    location: 'In the upper abdomen, on your left.',
    hint: 'Look for a curved pouch below the esophagus.',
    kind: 'Food pathway',
  },
  {
    id: 'liver',
    name: 'Liver',
    color: '#9f4d3c',
    function: 'It makes bile, which helps your body digest fats.',
    location: 'In the upper abdomen, mostly on your right.',
    hint: 'Find the large organ above the intestines.',
    kind: 'Digestive helper',
  },
  {
    id: 'gallbladder',
    name: 'Gallbladder',
    color: '#67815a',
    function: 'It stores bile and sends it to the small intestine.',
    location: 'A small sac under the liver.',
    hint: 'Look under the liver. Separate the organs to see it.',
    kind: 'Digestive helper',
  },
  {
    id: 'pancreas',
    name: 'Pancreas',
    color: '#d1a16a',
    function: 'It sends digestive juices to the small intestine.',
    location: 'Behind the stomach.',
    hint: 'Look behind the stomach for a long, flat organ.',
    kind: 'Digestive helper',
  },
  {
    id: 'small-intestine',
    name: 'Small intestine',
    color: '#dca097',
    function: 'It finishes digestion and absorbs most nutrients.',
    location: 'Coiled in the middle of the abdomen.',
    hint: 'Find the many loops inside the large intestine.',
    kind: 'Food pathway',
  },
  {
    id: 'large-intestine',
    name: 'Large intestine',
    color: '#b97975',
    function: 'It absorbs water and helps form solid waste.',
    location: 'Around the small intestine.',
    hint: 'Find the wider tube around the small intestine.',
    kind: 'Food pathway',
  },
  {
    id: 'rectum',
    name: 'Rectum',
    color: '#b56b72',
    function: 'It holds solid waste until it is ready to leave.',
    location: 'At the end of the large intestine.',
    hint: 'Look below the large intestine, inside the pelvis.',
    kind: 'Food pathway',
  },
  {
    id: 'anus',
    name: 'Anus',
    color: '#a9636c',
    function: 'This opening lets solid waste leave the body.',
    location: 'The final opening of the digestive tract.',
    hint: 'Look at the very end, below the rectum.',
    kind: 'Food pathway',
  },
];
export const BY_ID = Object.fromEntries(ORGANS.map((o) => [o.id, o]));
export const JOURNEY = [
  {
    id: 'mouth',
    title: '1. Chew the food',
    text: 'Teeth break food into smaller pieces. Saliva begins to break down starch.',
  },
  {
    id: 'esophagus',
    title: '2. Swallow',
    text: 'Food passes through the throat. Muscles in the esophagus push it down to the stomach.',
  },
  {
    id: 'stomach',
    title: '3. Mix and break down',
    text: 'The stomach mixes food with acid and digestive juices. The food becomes a soft mixture.',
  },
  {
    id: 'liver',
    helpers: ['gallbladder', 'pancreas'],
    title: '4. Meet the helpers',
    text: 'The liver makes bile. The gallbladder stores it. The pancreas makes digestive juices. These fluids enter the small intestine; food does not go through these three organs.',
  },
  {
    id: 'small-intestine',
    title: '5. Take in nutrients',
    text: 'Digestion finishes in the small intestine. Most nutrients pass through its wall into the body.',
  },
  {
    id: 'large-intestine',
    title: '6. Take in water',
    text: 'The large intestine absorbs more water. What remains becomes solid waste.',
  },
  {
    id: 'rectum',
    title: '7. Store the waste',
    text: 'The rectum holds solid waste before it leaves the body.',
  },
  {
    id: 'anus',
    title: '8. Leave the body',
    text: 'Solid waste leaves through the anus. The food journey is complete.',
  },
];
export function makePractice(random = Math.random) {
  const order = ORGANS.map((o) => o.id);
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  return { order, index: 0, solved: false, attempts: 0, firstTry: 0, complete: false };
}
export function answerPractice(state, id) {
  if (state.complete || state.solved || !BY_ID[id]) return null;
  state.attempts++;
  const correct = id === state.order[state.index];
  if (correct) {
    state.solved = true;
    if (state.attempts === 1) state.firstTry++;
  }
  return correct;
}
export function nextPractice(state) {
  if (!state.solved || state.complete) return false;
  if (state.index === state.order.length - 1) {
    state.complete = true;
    return true;
  }
  state.index++;
  state.solved = false;
  state.attempts = 0;
  return true;
}
