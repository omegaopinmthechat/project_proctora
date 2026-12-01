export interface PageMeta {
  page: number;
  pageSize: number;
  total: number;
}

export function paginate(page: number, pageSize: number): { skip: number; take: number } {
  return { skip: (page - 1) * pageSize, take: pageSize };
}

export function buildMeta(page: number, pageSize: number, total: number): PageMeta {
  return { page, pageSize, total };
}
