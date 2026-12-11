// "1 artículo", "3 artículos": en lugar de "artículo(s)"
export const pl = (n, one, many) => `${n ?? 0} ${Number(n) === 1 ? one : many}`;
