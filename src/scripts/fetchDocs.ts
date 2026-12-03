/* eslint-disable no-console */

import type {
  GithubAPIResponse,
  Heading,
  ParsedDoc,
  Topic,
  TopicGroup,
} from '@root/collections/Docs/types'

/* eslint-disable no-useless-escape */
import matter from '@11ty/gray-matter'
import { topicOrder } from '@root/collections/Docs/topicOrder'
import fs from 'fs'
import path from 'path'

const githubAPI = 'https://api.github.com/repos/payloadcms/payload'
const headers = {
  Accept: 'application/vnd.github.v3+json.html',
  Authorization: `token ${process.env.GITHUB_ACCESS_TOKEN}`,
}

type Ref = ('2.x' | '3.x' | 'main') | ({} & string)
type Source = 'github' | 'local'
type Version = ('v2' | 'v3' | 'v4') | ({} & string)

// Passed explicitly so concurrent calls don't share state.
type FetchContext = {
  ref: Ref
  source: Source
  version: Version
}

const rejectJavaScriptFrontMatter = (): never => {
  throw new Error('JavaScript front matter is not supported')
}

// Front matter is YAML or JSON only.
const frontMatterOptions = {
  engines: {
    javascript: rejectJavaScriptFrontMatter,
    js: rejectJavaScriptFrontMatter,
  },
}

export function parseFrontMatter(raw: string): matter.GrayMatterFile<string> {
  return matter(raw, frontMatterOptions)
}

const branchNamePattern = /^[\w.-]+(?:\/[\w.-]+)*$/

// True only for the exact name of an existing branch on payloadcms/payload.
export async function isPayloadBranch(branch: unknown): Promise<boolean> {
  if (
    typeof branch !== 'string' ||
    branch.length === 0 ||
    branch.length > 255 ||
    branch.startsWith('refs/') ||
    branch.includes('..') ||
    !branchNamePattern.test(branch)
  ) {
    return false
  }

  try {
    const encodedBranch = branch.split('/').map(encodeURIComponent).join('/')
    const response = await fetch(`${githubAPI}/branches/${encodedBranch}`, {
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `token ${process.env.GITHUB_ACCESS_TOKEN}`,
      },
    })

    if (!response.ok) {
      return false
    }

    const data: { name?: unknown } = await response.json()
    return data.name === branch
  } catch (_e) {
    return false
  }
}

const decodeBase64 = (string: string) => {
  const buff = Buffer.from(string, 'base64')
  return buff.toString('utf8')
}

function slugify(string: string): string {
  const a = 'àáâäæãåāăąçćčđďèéêëēėęěğǵḧîïíīįìłḿñńǹňôöòóœøōõőṕŕřßśšşșťțûüùúūǘůűųẃẍÿýžźż·/_,:;'
  const b = 'aaaaaaaaaacccddeeeeeeeegghiiiiiilmnnnnoooooooooprrsssssttuuuuuuuuuwxyyzzz------'
  const p = new RegExp(a.split('').join('|'), 'g')

  return string
    .toString()
    .toLowerCase()
    .replace(/\s+/g, '-') // Replace spaces with -
    .replace(p, (c) => b.charAt(a.indexOf(c))) // Replace special characters
    .replace(/&/g, '-and-') // Replace & with 'and'
    .replace(/[^\w\-]+/g, '') // Remove all non-word characters
    .replace(/-{2,}/g, '-') // Replace multiple - with single -
    .replace(/^-+/, '') // Trim - from start of text
    .replace(/-+$/, '') // Trim - from end of text
}

function getHeadings(source: string): Heading[] {
  let insideCodeBlock = false
  const headingLines = source.split('\n').filter((line) => {
    if (line.match(/^```/)) {
      insideCodeBlock = !insideCodeBlock
    }
    if (insideCodeBlock) {
      return false
    }
    return line.match(/^#{1,3}\s.+/gm)
  })

  return headingLines.map((raw) => {
    const textWithAnchor = raw.replace(/^#{2,}\s/, '') // Remove heading hashes
    const customAnchorMatch = textWithAnchor.match(/#([\w-]+)\s*$/)
    const customAnchor = customAnchorMatch?.[1]
    const text = customAnchorMatch
      ? textWithAnchor.slice(0, customAnchorMatch.index).trim()
      : textWithAnchor
    const level = raw.startsWith('###') ? 3 : 2
    const anchor = slugify(customAnchor ? customAnchor.trim() : text.trim())
    return { id: anchor, anchor, level, text: text.trim() }
  })
}

function getLocalDocsPath({ ref }: FetchContext): string {
  const nodeModuleDocsPath = path.join(process.cwd(), './node_modules/payload/docs')
  const docDirs = {
    v2: process.env.DOCS_DIR_V2 ? path.resolve(process.env.DOCS_DIR_V2) : nodeModuleDocsPath,
    v3: process.env.DOCS_DIR_V3 ? path.resolve(process.env.DOCS_DIR_V3) : nodeModuleDocsPath,
    v4: process.env.DOCS_DIR_V4 ? path.resolve(process.env.DOCS_DIR_V4) : nodeModuleDocsPath,
  }
  return docDirs?.[ref] || nodeModuleDocsPath
}

async function getFilenames(
  context: FetchContext,
  { topicSlug }: { topicSlug: string },
): Promise<string[]> {
  const { ref, source } = context
  if (source === 'github') {
    try {
      const docs = await fetch(
        `${githubAPI}/contents/docs/${topicSlug}?ref=${encodeURIComponent(ref)}`,
        {
          headers,
        },
      ).then((res) => res.json())

      if (docs && Array.isArray(docs)) {
        return docs.map((doc) => doc.name)
      } else if (docs && typeof docs === 'object' && 'message' in docs) {
        console.error(`Error fetching ${topicSlug} for ref: ${ref}. Reason: ${docs.message}`)
      }
      return []
    } catch (_e) {
      return []
    }
  } else {
    const filePath = path.join(getLocalDocsPath(context), `./${topicSlug}`)
    if (!fs.existsSync(filePath)) {
      return []
    }
    return fs.readdirSync(filePath)
  }
}

async function getDocMatter(
  context: FetchContext,
  { docFilename, topicSlug }: { docFilename: string; topicSlug: string },
) {
  const { ref, source, version } = context
  if (source === 'github') {
    const response = await fetch(
      `${githubAPI}/contents/docs/${topicSlug}/${docFilename}?ref=${encodeURIComponent(ref)}`,
      {
        headers,
      },
    )

    if (!response.ok) {
      throw new Error(
        `Failed to fetch ${version} documentation file ${topicSlug}/${docFilename}: ${response.status} ${response.statusText}`,
      )
    }

    const json: GithubAPIResponse = await response.json()

    if (!json.content) {
      throw new Error(
        `GitHub returned no content for ${version} documentation file ${topicSlug}/${docFilename}`,
      )
    }

    const parsedDoc = parseFrontMatter(decodeBase64(json.content))
    parsedDoc.content = parsedDoc.content
      .replace(/\(\/docs\//g, '(../')
      .replace(/"\/docs\//g, '"../')
      .replace(/https:\/\/payloadcms.com\/docs\//g, '../')
    return parsedDoc
  } else {
    const rawDoc = fs.readFileSync(
      `${getLocalDocsPath(context)}/${topicSlug}/${docFilename}`,
      'utf8',
    )
    if (rawDoc) {
      return parseFrontMatter(rawDoc)
    }
    return null
  }
}

export async function fetchDocs(args?: {
  ref?: Ref
  source?: Source
  version?: Version
}): Promise<TopicGroup[]> {
  const context: FetchContext = {
    ref: args?.ref ?? '3.x',
    source: args?.source ?? 'github',
    version: args?.version ?? 'v3',
  }
  const { version } = context

  const topics: TopicGroup[] = (
    await Promise.all(
      topicOrder[version].map(
        async ({ groupLabel, topics: topicsGroup }) => ({
          groupLabel,
          topics: (
            await Promise.all(
              topicsGroup
                .map(async (key) => {
                  const topicSlug = key.toLowerCase()
                  const filenames = await getFilenames(context, { topicSlug })

                  if (filenames.length === 0) {
                    return null
                  }

                  const parsedDocs: ParsedDoc[] = (
                    await Promise.all(
                      filenames
                        .map(async (docFilename) => {
                          const docMatter = await getDocMatter(context, {
                            docFilename,
                            topicSlug,
                          })

                          if (!docMatter) {
                            return null
                          }

                          return {
                            slug: docFilename.replace('.mdx', ''),
                            content: docMatter.content,
                            desc: docMatter.data.desc || docMatter.data.description || '',
                            headings: getHeadings(docMatter.content),
                            keywords: docMatter.data.keywords || '',
                            label: docMatter.data.label,
                            order: docMatter.data.order,
                            title: docMatter.data.title,
                          }
                        })
                        .filter(Boolean),
                    )
                  ).filter(Boolean) as ParsedDoc[]

                  return {
                    slug: topicSlug,
                    docs: parsedDocs.sort((a, b) => a.order - b.order),
                    label: key,
                  } as Topic
                })
                .filter(Boolean),
            )
          ).filter(Boolean),
        }),
        [],
      ),
    )
  ).filter(Boolean) as TopicGroup[]

  return topics
}

export async function fetchSingleDoc(args: {
  docFilename: string
  ref?: Ref
  source?: Source
  topicGroupLabel: string
  topicSlug: string
  version?: Version
}): Promise<null | TopicGroup> {
  const context: FetchContext = {
    ref: args?.ref ?? '3.x',
    source: args?.source ?? 'github',
    version: args?.version ?? 'v3',
  }
  const { version } = context

  const topicGroupDefinition = topicOrder[version].find(
    (group) => group.groupLabel === args.topicGroupLabel,
  )

  const topicGroup: TopicGroup = {
    groupLabel: topicGroupDefinition?.groupLabel as string,
    topics: [
      {
        slug: args.topicSlug,
        // get label from  topicGroupDefinition
        docs: [],
        label: topicGroupDefinition?.topics.find(
          (topic) => topic.toLowerCase() === args.topicSlug,
        ) as string,
      },
    ],
  }

  const docMatter = await getDocMatter(context, {
    docFilename: args.docFilename,
    topicSlug: args.topicSlug,
  })

  if (!docMatter) {
    return null
  }

  topicGroup.topics[0].docs.push({
    slug: args.docFilename.replace('.mdx', ''),
    content: docMatter.content,
    desc: docMatter.data.desc || docMatter.data.description || '',
    headings: getHeadings(docMatter.content),
    keywords: docMatter.data.keywords || '',
    label: docMatter.data.label,
    order: docMatter.data.order,
    title: docMatter.data.title,
  })

  return topicGroup
}
