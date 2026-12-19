import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createRecommendationDeck, hasChildScene } from '../src/serendipity/recommendation.js'
import { labelOf, preparedKey } from '../src/serendipity/prepared-format.js'
import cards from '../src/serendipity/prepared-ideas.json' with { type: 'json' }
import groups from '../src/serendipity/words.json' with { type: 'json' }

const category = new Map(groups.flatMap(group => group.entries.map(word => [word, group.category])))
const entries = cards.map(card => ({
  key: preparedKey(card.words), words: card.words.map(labelOf),
  categories: card.words.map(word => category.get(labelOf(word)) ?? '공개 소재'),
  title: card.title, description: card.description,
}))

function seeded(state) {
  return () => ((state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 2 ** 32)
}

test('each visitor sees every card once per cycle, including after restoring saved progress', () => {
  const deck = createRecommendationDeck(entries)
  const firstThirty = new Set()
  const children = new Set(entries.filter(entry => hasChildScene(entry.title + ' ' + entry.description)).map(entry => entry.key))
  for (let seed = 1; seed <= 32; seed++) {
    let progress
    let previous
    const random = seeded(seed)
    const sample = []
    for (let cycle = 0; cycle < 2; cycle++) {
      const seen = new Set()
      for (let index = 0; index < entries.length; index++) {
        const result = deck.draw(progress, previous, random)
        assert.notEqual(result.key, previous)
        assert.ok(!seen.has(result.key))
        assert.ok(!(children.has(previous) && children.has(result.key)))
        seen.add(result.key)
        previous = result.key
        progress = deck.read(JSON.parse(JSON.stringify(result.progress)))
        if (sample.length < 30) sample.push(result.key)
      }
      assert.equal(seen.size, entries.length)
    }
    firstThirty.add(sample.join('|'))
  }
  assert.ok(firstThirty.size > 1)
})

test('keeps surviving history after a library change and avoids repeating an explicitly selected card', () => {
  const make = key => ({ key, words: [key], categories: [], title: '', description: '' })
  const deck = createRecommendationDeck(['a', 'b', 'c', 'new'].map(make))
  const history = deck.read({ seen: ['a', 'removed', 'b', 'a'], recent: ['removed', 'b'], revision: 5 })
  assert.deepEqual(history, { seen: ['a', 'b'], recent: ['b'], revision: 5, cycle: 0 })
  const next = deck.draw(history, 'c', () => 0)
  assert.equal(next.key, 'new')
  assert.equal(next.progress.revision, 6)
})

test('a restored last unseen card completes one cycle before the next draw', () => {
  const entries = ['a', 'b', 'z'].map(key => ({ key, words: [key], categories: [], title: '', description: '' }))
  const deck = createRecommendationDeck(entries)
  const history = { seen: ['a', 'b'], recent: ['a', 'b'], revision: 2 }
  const restored = deck.visit(history, 'z')
  assert.deepEqual(restored, { seen: ['a', 'b', 'z'], recent: ['a', 'b', 'z'], revision: 3, cycle: 0 })
  assert.deepEqual(deck.visit(restored, 'z'), restored)
  const next = deck.draw(restored, 'z', () => 0)
  assert.notEqual(next.key, 'z')
  assert.deepEqual(next.progress.seen, [next.key])
  assert.equal(next.progress.revision, 4)
  assert.equal(next.progress.cycle, 1)
  assert.deepEqual(deck.draw(history, 'z', () => 0), next)
})

test('separates recent words, categories and similar scene descriptions', () => {
  const make = (key, words, categories, description) => ({ key, words, categories, title: '', description })
  const deck = createRecommendationDeck([
    make('shown', ['우산'], ['생활용품'], '분실물 센터에서 보관 번호를 확인한다'),
    make('word', ['우산'], ['미술'], '벽에 색을 입힌다'),
    make('category', ['비누'], ['생활용품'], '압력으로 비눗방울을 만든다'),
    make('scene', ['기록'], ['일'], '분실물 센터에서 보관 번호를 확인한다'),
    make('different', ['바이올린'], ['음악'], '현을 튕겨 낮은 소리를 낸다'),
  ])
  const next = deck.draw({ seen: ['shown'], recent: ['shown'], revision: 1 }, 'shown', () => 0)
  assert.equal(next.key, 'different')
})

test('prefers a different scene when recent cards focus on children', () => {
  assert.ok(hasChildScene('아이가 계단에 선다.'))
  assert.ok(!hasChildScene('아이디어를 적는다.'))
  const make = (key, description) => ({ key, title: '', words: [], categories: [], description })
  const deck = createRecommendationDeck([
    make('seen', '아이가 바람을 관찰한다.'),
    make('child', '꼬마가 식탁에서 만든다.'),
    make('other', '주방장이 그릇을 나른다.'),
  ])
  assert.equal(deck.draw({ seen: ['seen'], recent: ['seen'] }, 'seen', () => 0).key, 'other')
})
