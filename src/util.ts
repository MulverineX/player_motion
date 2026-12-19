import { type AllowConst, raw, type MCFunctionClass, type Score } from 'sandstone'
import type { Range } from 'sandstone/arguments'
import { rangeParser } from 'sandstone/variables'

export type Tuple<T, N extends number, R extends readonly unknown[] = []> = R['length'] extends N ? R : Tuple<T, N, readonly [T, ...R]>

type IMPDocDirectives = {
    deprecated?: string,
    scores?: AllowConst<IMPDocScore[]>,
    returns?: {
        range?: Range | { any_of: AllowConst<number[]> },
        description?: string,
    },
}

type IMPDocScore = {
    score: Score,
    range?: Range | { any_of: AllowConst<number[]> },
    description?: string,
}

export const bl = () => raw('')
export const c = (comment: string) => raw(`#${comment}`)

export function add_header(mcfunction: MCFunctionClass, description: string, directives?: AllowConst<IMPDocDirectives>) {
    const bc = () => raw('#')
    c(`> ${mcfunction.name}`)
    c(`#`)
    if (directives?.deprecated) {
        for (const line of directives.deprecated.split('\n')) {
            c(` @deprecated - ${line}`)
        }
        bc()
    }
    for (const line of description.split('\n')) {
        c(` ${line}`)
    }
    if (directives) {
        if (directives.scores) {
            bc()
            for (const [i, score] of Object.entries(directives.scores)) {
                const identity = `${score.score}`
                const range = score.range ? ` (${
                    typeof score.range === 'object' && 'any_of' in score.range ? 
                        score.range.any_of.join(' | ')
                        : rangeParser(mcfunction.pack.core, score.range)
                })` : ''
                const desc_lines = score.description?.split('\n')

                c(` @score ${identity}${range}${desc_lines ? ` - ${desc_lines[0]}` : ''}`)

                if (desc_lines && desc_lines.length > 1) {
                    const indent = `        ${' '.repeat(identity.length + range.length)}   `
                    for (const line of desc_lines.slice(1)) {
                        c(`${indent}${line}`)
                    }
                    if (Number(i) !== directives.scores.length - 1) {
                        bc()
                    }
                }
            }
        }
        if (directives.returns) {
            bc()
            const range = directives.returns.range ? ` (${
                typeof directives.returns.range === 'object' && 'any_of' in directives.returns.range ? 
                    directives.returns.range.any_of.join(' | ')
                    : rangeParser(mcfunction.pack.core, directives.returns.range)
            })` : ''
            const desc_lines = directives.returns.description?.split('\n')

            c(` @returns${range}${desc_lines ? ` - ${desc_lines[0]}` : ''}`)

            if (desc_lines && desc_lines.length > 1) {
                const indent = `         ${' '.repeat(range.length)}   `
                for (const line of desc_lines.slice(1)) {
                    if (line === '') {
                        bc()
                    } else {
                        c(`${indent}${line}`)
                    }
                }
            }
        }
    }
    c(`#`)
    bl()
}

export function section(title: string, code: () => void) {
    c(`## ${title}`)
    code()
    c('##')
    bl()
}

export function h3(title: string) {
    c(`# ${title}`)
}

export const space = '𖦹'
const leading_space = new RegExp(/^(\s+)/)

export function indentnt(strings: TemplateStringsArray, ...inserts: unknown[]) {
    let raw = ''

    for (const [i, string] of strings.entries()) {
        raw += string

        const insert = inserts[i]

        if (insert !== undefined && insert !== null) {
            raw += `${insert}`
        }
    }
    raw = raw.slice(raw[0] === '\n' ? 1 : 0).trimEnd()

    const lines = raw.split('\n')
    let indent = 0
    for (const line of lines) {
        if (line[0] === ' ') {
            const this_indent = leading_space.exec(line)![0].length
            if (indent === 0 || this_indent < indent) {
                indent = this_indent
            }
        }
    }
    let result = ''
    for (let i = 0; i < lines.length; i++) {
        if (indent > 0) {
            result += lines[i].slice(indent)
        } else {
            result += lines[i]
        }
        if (i !== lines.length - 1) {
            result += '\n'
        }
    }

    return result.replaceAll(space, ' ')
}
