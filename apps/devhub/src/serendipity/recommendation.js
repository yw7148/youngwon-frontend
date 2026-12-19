const recentLimit = 6

function sceneTerms(text) {
  return new Set(text.toLowerCase().match(/[\p{L}\p{N}]{2,}/gu) ?? [])
}

export function hasChildScene(text) {
  return /(^|[^가-힣])(?:아이|어린이|꼬마)(?:들)?(?:가|는|도|를|의|와|에게|만)?(?=$|[^가-힣])/u.test(text)
}

export function createRecommendationDeck(cards) {
  const catalog = new Map(cards.map(({ key, words, categories, title, description }) => [
    key, {
      words: new Set(words), categories: new Set(categories), scene: sceneTerms(title + ' ' + description),
      child: hasChildScene(title + ' ' + description),
    },
  ]))

  function read(value) {
    const validKeys = keys => Array.isArray(keys) ? keys.filter(key => catalog.has(key)) : []
    return {
      seen: [...new Set(validKeys(value?.seen))],
      recent: validKeys(value?.recent).slice(-recentLimit),
      revision: Number.isSafeInteger(value?.revision) && value.revision >= 0 ? value.revision : 0,
      cycle: Number.isSafeInteger(value?.cycle) && value.cycle >= 0 ? value.cycle : 0,
    }
  }

  function draw(history, current, random = Math.random) {
    const { seen, recent, revision, cycle } = read(history)
    const keys = [...catalog.keys()]
    const last = recent.at(-1)
    const used = new Set(seen)
    const unseen = keys.filter(key => !used.has(key))
    const visible = current ?? last
    if (unseen.length === 1 && unseen[0] === visible) {
      // The visible card can finish a cycle advanced by another tab or an older client.
      return draw(visit(history, visible), current, random)
    }
    const available = unseen.length ? unseen : keys
    const different = available.filter(key => key !== current && key !== last)
    const eligible = available.filter(key => key !== (current ?? last))
    let candidates = different.length ? different : eligible.length ? eligible : available
    const childScenes = candidates.filter(key => catalog.get(key).child)
    const otherScenes = candidates.filter(key => !catalog.get(key).child)
    if (childScenes.length && otherScenes.length) {
      // Space child scenes out as the cycle advances, instead of deferring
      // most of them to the end of the library.
      const followsChild = catalog.get(current ?? last)?.child
      candidates = !followsChild && random() < childScenes.length / otherScenes.length ? childScenes : otherScenes
    }
    const weights = { words: new Map(), categories: new Map(), scene: new Map() }
    recent.forEach((key, index) => {
      for (const [feature, totals] of Object.entries(weights)) {
        for (const term of catalog.get(key)[feature]) totals.set(term, (totals.get(term) ?? 0) + index + 1)
      }
    })
    const overlap = (terms, totals) => [...terms].reduce((sum, term) => sum + (totals.get(term) ?? 0), 0)
    const scored = candidates.map(key => {
      const card = catalog.get(key)
      const score = 12 * overlap(card.words, weights.words)
        + 3 * overlap(card.categories, weights.categories)
        + 8 * overlap(card.scene, weights.scene) / Math.max(1, card.scene.size)
      return { key, score }
    })
    const best = Math.min(...scored.map(candidate => candidate.score))
    const pool = scored.filter(({ score }) => score <= best + 2)
    const key = pool[Math.floor(random() * pool.length)].key
    return {
      key,
      progress: {
        seen: [...(unseen.length ? seen : []), key], recent: [...recent, key].slice(-recentLimit),
        revision: revision + 1, cycle: unseen.length ? cycle : cycle + 1,
      },
    }
  }

  function visit(history, key) {
    const { seen, recent, revision, cycle } = read(history)
    if (!catalog.has(key) || (seen.includes(key) && recent.at(-1) === key)) return { seen, recent, revision, cycle }
    return {
      seen: seen.includes(key) ? seen : [...seen, key],
      recent: [...recent, key].slice(-recentLimit),
      revision: revision + 1,
      cycle,
    }
  }

  return { read, draw, visit }
}
