// Small multinomial Naive Bayes NLP classifier trained on illustrative examples.
// Educational only: not a trained financial risk or project success predictor.
const examples = {
  Education: [
    'student learning platform exam revision study assistant',
    'online course university classroom teaching tutor',
    'education flashcards quiz homework students',
    'language learning school lessons academic training',
    'educational app mathematics study exam preparation',
  ],
  Technology: [
    'artificial intelligence machine learning software automation',
    'blockchain smart contract decentralized web application',
    'robotics sensor internet things device engineering',
    'cybersecurity data analytics computer programming',
    'mobile app cloud database software development',
  ],
  Environment: [
    'solar energy renewable electricity climate sustainability',
    'recycling waste plastic pollution environment',
    'water conservation agriculture sustainable farming',
    'green transport carbon emissions clean energy',
    'environment biodiversity conservation ecosystem trees',
  ],
  Health: [
    'healthcare patient clinic hospital medical appointment',
    'fitness exercise wellness nutrition health',
    'mental health support stress wellbeing',
    'medical research laboratory biology disease',
    'health monitoring accessibility care patients',
  ],
} as const

type Category = keyof typeof examples
const categories = Object.keys(examples) as Category[]
const tokenize = (text: string) => text.toLowerCase().match(/[a-z]{2,}/g) ?? []
const vocabulary = new Set<string>()
const models = categories.map(category => {
  const counts = new Map<string, number>()
  let total = 0
  for (const example of examples[category]) {
    for (const word of tokenize(example)) {
      vocabulary.add(word)
      counts.set(word, (counts.get(word) ?? 0) + 1)
      total++
    }
  }
  return { category, counts, total }
})

export function classifyProject(text: string): Category | 'Unclassified' {
  const words = tokenize(text).filter(word => vocabulary.has(word))
  if (words.length === 0) return 'Unclassified'
  const scores = models.map(model => ({
    category: model.category,
    score: Math.log(1 / categories.length) + words.reduce((score, word) =>
      score + Math.log(((model.counts.get(word) ?? 0) + 1) / (model.total + vocabulary.size)), 0),
  })).sort((a, b) => b.score - a.score)
  return scores[0].category
}

export function analyzeProject(title: string, description: string) {
  const category = classifyProject(`${title} ${description}`)
  const tips: string[] = []
  if (title.trim().length < 8) tips.push('Choose a specific title that explains the idea.')
  if (description.trim().length < 100) tips.push('Expand the description: problem, proposed solution and intended users.')
  tips.push('Define measurable deliverables and attach evidence for each milestone.')
  tips.push('Explain the funding budget and how each milestone will use STC.')
  if (category === 'Unclassified') tips.push('Add more domain-specific English words; the training vocabulary is small.')
  const plans: Record<Category | 'Unclassified', string[]> = {
    Education: ['Learner needs and design', 'Learning prototype', 'Student testing', 'Final learning demo'],
    Technology: ['Requirements and architecture', 'Working prototype', 'Technical validation', 'Final release'],
    Environment: ['Baseline research', 'Pilot solution', 'Impact measurement', 'Final impact report'],
    Health: ['Needs and safety research', 'Non-clinical prototype', 'Usability validation', 'Final report'],
    Unclassified: ['Research and design', 'Prototype', 'Testing', 'Final delivery'],
  }
  return { category, tips, milestones: plans[category].map((name, i) => ({ name, share: [20, 30, 30, 20][i] })) }
}

// Amounts are integer STC base units, matching V3 Solidity rounding.
export function estimateCommission(gross: bigint) {
  if (gross < 0n) throw new Error('Amount must be nonnegative')
  const fee = gross * 200n / 10000n
  return { fee, net: gross - fee }
}
