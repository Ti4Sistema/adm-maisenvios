// Gera combinações em que cada par de valores de duas dimensões aparece ao
// menos uma vez ("todos os pares"). Testar todas as combinações passaria de
// milhões de cotações; os pares pegam a maioria dos erros que só aparecem quando
// duas configurações se encontram. O resultado é sempre o mesmo para a mesma
// entrada, para que os cenários (e as referências gravadas) não mudem sozinhos.

export type Dimensions = Record<string, readonly (string | number)[]>;
export type Combination = Record<string, string | number>;

export function allPairs(dimensions: Dimensions): Combination[] {
  const keys = Object.keys(dimensions).filter((key) => dimensions[key].length > 0);
  if (!keys.length) return [];
  if (keys.length === 1) return dimensions[keys[0]].map((value) => ({ [keys[0]]: value }));

  // Pares ainda não cobertos, como "i:a|j:b" com i < j (índices das dimensões e dos valores).
  const uncovered = new Set<string>();
  const pairKey = (i: number, a: number, j: number, b: number) => `${i}:${a}|${j}:${b}`;
  for (let i = 0; i < keys.length; i++) {
    for (let j = i + 1; j < keys.length; j++) {
      for (let a = 0; a < dimensions[keys[i]].length; a++) {
        for (let b = 0; b < dimensions[keys[j]].length; b++) uncovered.add(pairKey(i, a, j, b));
      }
    }
  }

  const rows: number[][] = [];
  while (uncovered.size) {
    // Começa pelo primeiro par que falta e completa as outras dimensões com o
    // valor que cobre mais pares novos (no empate, o primeiro da lista).
    const [first] = uncovered;
    const [[i, a], [j, b]] = first.split('|').map((part) => part.split(':').map(Number));
    const row: number[] = new Array(keys.length).fill(-1);
    row[i] = a;
    row[j] = b;

    for (let k = 0; k < keys.length; k++) {
      if (row[k] !== -1) continue;
      let best = 0;
      let bestGain = -1;
      for (let v = 0; v < dimensions[keys[k]].length; v++) {
        let gain = 0;
        for (let other = 0; other < keys.length; other++) {
          if (other === k || row[other] === -1) continue;
          const key = other < k ? pairKey(other, row[other], k, v) : pairKey(k, v, other, row[other]);
          if (uncovered.has(key)) gain++;
        }
        if (gain > bestGain) {
          best = v;
          bestGain = gain;
        }
      }
      row[k] = best;
    }

    for (let x = 0; x < keys.length; x++) {
      for (let y = x + 1; y < keys.length; y++) uncovered.delete(pairKey(x, row[x], y, row[y]));
    }
    rows.push(row);
  }

  return rows.map((row) => Object.fromEntries(keys.map((key, index) => [key, dimensions[key][row[index]]])));
}
