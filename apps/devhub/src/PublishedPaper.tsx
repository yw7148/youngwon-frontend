import { ArrowUpRightIcon } from 'lucide-react'
import type { PublicationInput } from './api-contract'
import { publicLink } from './public-api'

// Shared between the public detail and the owner's explicit publication preview.
export function PublishedPaper({ fields }: { fields: PublicationInput }) {
  const link = publicLink(fields.link)
  return (
    <>
      <h2>{fields.title}</h2>
      <p className="published-memo">{fields.memo}</p>
      {link && <a className="detail-link" href={link} target="_blank" rel="noopener noreferrer">공개 링크 <ArrowUpRightIcon aria-hidden="true" /></a>}
    </>
  )
}
