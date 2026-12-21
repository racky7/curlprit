import { Link } from '@tanstack/react-router'
import {
  columnFilteringFeature,
  createColumnHelper,
  createFilteredRowModel,
  createSortedRowModel,
  filterFn_includesString,
  rowSortingFeature,
  sortFn_basic,
  sortFn_text,
  tableFeatures,
  useTable,
} from '@tanstack/react-table'
import { ArrowDown, ArrowUp, ChevronsUpDown, Search } from 'lucide-react'

import CheckStatus from '@/components/check-status'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { formatInterval } from '@/lib/check-format'
import type { Check } from '@/queries/checks'

const features = tableFeatures({
  columnFilteringFeature,
  filteredRowModel: createFilteredRowModel(),
  filterFns: { includesString: filterFn_includesString },
  rowSortingFeature,
  sortedRowModel: createSortedRowModel(),
  sortFns: { basic: sortFn_basic, text: sortFn_text },
})

const helper = createColumnHelper<typeof features, Check>()

const columns = helper.columns([
  helper.accessor('name', {
    header: 'Name',
    sortFn: 'text',
    filterFn: 'includesString',
    cell: ({ row: { original: check } }) => <NameCell check={check} />,
  }),
  helper.accessor((check) => (check.isActive ? 'Active' : 'Paused'), {
    id: 'status',
    header: 'Status',
    sortFn: 'text',
    cell: ({ row }) => <CheckStatus isActive={row.original.isActive} />,
  }),
  helper.accessor('intervalSeconds', {
    header: 'Frequency',
    sortFn: 'basic',
    sortDescFirst: false,
    cell: ({ getValue }) => formatInterval(getValue()),
  }),
])

const ARIA_SORT = { asc: 'ascending', desc: 'descending' } as const
const SORT_ICONS = { asc: ArrowUp, desc: ArrowDown }

/** Every check, in the order given until a column is sorted. */
export default function ChecksTable({ checks }: { checks: Check[] }) {
  const table = useTable({ features, columns, data: checks, getRowId: (check) => check.id })
  const nameColumn = table.getColumn('name')
  const filterValue = nameColumn?.getFilterValue()
  const search = typeof filterValue === 'string' ? filterValue : ''
  const { rows } = table.getRowModel()

  return (
    <div className="flex flex-col gap-3">
      <div className="relative max-w-xs">
        <Search
          className="text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2"
          aria-hidden
        />
        <Input
          type="search"
          aria-label="Search checks by name"
          placeholder="Search by name"
          className="pl-8"
          value={search}
          onChange={(event) => nameColumn?.setFilterValue(event.target.value)}
        />
      </div>
      <Card className="py-0">
        <Table className="min-w-lg table-fixed">
          <TableHeader>
            {table.getHeaderGroups().map((group) => (
              <TableRow key={group.id} className="hover:bg-transparent">
                {group.headers.map((header) => {
                  const sorted = header.column.getIsSorted()
                  const SortIcon = sorted ? SORT_ICONS[sorted] : ChevronsUpDown
                  return (
                    <TableHead
                      key={header.id}
                      aria-sort={sorted ? ARIA_SORT[sorted] : undefined}
                      className="not-first:w-32 sm:not-first:w-44"
                    >
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={header.column.getToggleSortingHandler()}
                      >
                        <table.FlexRender header={header} />
                        <SortIcon
                          className={sorted ? undefined : 'text-muted-foreground'}
                          aria-hidden
                        />
                      </Button>
                    </TableHead>
                  )
                })}
              </TableRow>
            ))}
          </TableHeader>
          <TableBody>
            {rows.map((row) => (
              <TableRow key={row.id}>
                {row.getAllCells().map((cell) => (
                  <TableCell key={cell.id} className="px-4.5 py-3 whitespace-normal">
                    <table.FlexRender cell={cell} />
                  </TableCell>
                ))}
              </TableRow>
            ))}
            {rows.length === 0 && (
              <TableRow className="hover:bg-transparent">
                <TableCell
                  colSpan={columns.length}
                  className="text-muted-foreground py-10 text-center whitespace-normal wrap-anywhere"
                >
                  No checks match “{search}”.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </Card>
    </div>
  )
}

function NameCell({ check }: { check: Check }) {
  const { method, url } = check.config

  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <Link
        to="/checks/$checkId"
        params={{ checkId: check.id }}
        title={check.name}
        className="focus-visible:ring-ring/50 truncate rounded-sm font-medium outline-none hover:underline focus-visible:ring-3"
      >
        {check.name}
      </Link>
      <span title={`${method} ${url}`} className="text-muted-foreground truncate font-mono text-xs">
        {method} {url}
      </span>
    </div>
  )
}
