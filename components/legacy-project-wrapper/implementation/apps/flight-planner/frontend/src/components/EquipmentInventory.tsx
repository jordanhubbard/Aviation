import { useState } from 'react'
import {
  Box, Button, Card, CardContent, Stack, Table, TableBody, TableCell, TableContainer,
  TableHead, TableRow, TextField, Typography,
} from '@mui/material'
import type { AircraftEquipmentCell, AircraftEquipmentInventory, AircraftEquipmentRecord } from '@aviation/shared-sdk/aviation/aircraft-library'

const initial: AircraftEquipmentInventory = {
  description: '', source: null, columns: ['Equipment'], rows: [],
}

export default function EquipmentInventory({
  registration, record, save, busy,
}: {
  registration: string
  record: AircraftEquipmentRecord | null
  save: (draft: AircraftEquipmentInventory, revision: number) => void
  busy: boolean
}) {
  const [draft, setDraft] = useState(record?.inventory ?? initial)
  const [dirty, setDirty] = useState(false)
  const [column, setColumn] = useState('')
  const [row, setRow] = useState<AircraftEquipmentCell[] | null>(null)
  const [editingIndex, setEditingIndex] = useState<number | null>(null)
  const name = (index: number) => draft.columns[index]?.trim() || `Column ${index + 1}`

  function addColumn() {
    const label = column.trim()
    if (!label || draft.columns.length >= 64) return
    setDraft({
      ...draft,
      columns: [...draft.columns, label],
      rows: draft.rows.map((entry) => ({ ...entry, cells: [...entry.cells, null] })),
    })
    setDirty(true)
    setColumn('')
  }

  function keepRow() {
    if (!row?.some((value) => value !== null && String(value).trim())) return
    const rows = editingIndex === null
      ? [...draft.rows, { source_row: null, cells: row }]
      : draft.rows.map((entry, index) => index === editingIndex ? { ...entry, cells: row } : entry)
    setDraft({ ...draft, rows })
    setDirty(true)
    setRow(null)
    setEditingIndex(null)
  }

  return (
    <Card>
      <CardContent>
        <Stack spacing={2}>
          <Typography variant="h6" component="h3">Installed equipment for {registration}</Typography>
          {draft.description && <Typography>{draft.description}</Typography>}
          {draft.source && <Typography variant="body2">Source worksheet {draft.source.worksheet}</Typography>}
          {draft.rows.length > 0 ? (
            <TableContainer tabIndex={0} role="region" aria-label="Scrollable equipment inventory">
              <Table
                size="small"
                aria-label={`Equipment for ${registration}`}
                sx={{
                  '& .MuiTableCell-root': { minWidth: 112, maxWidth: 320 },
                  '& .MuiTableCell-head': { overflowWrap: 'normal', whiteSpace: 'nowrap' },
                  '& .MuiTableCell-root:last-child': { minWidth: 72 },
                }}
              >
                <TableHead>
                  <TableRow>
                    {draft.columns.map((_, i) => <TableCell key={i} scope="col">{name(i)}</TableCell>)}
                    <TableCell scope="col">Edit</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {draft.rows.map((entry, i) => (
                    <TableRow key={entry.source_row ?? `additional-${i}`}>
                      {entry.cells.map((value, j) => (
                        <TableCell key={j}>{value === null ? '' : String(value)}</TableCell>
                      ))}
                      <TableCell>
                        <Button disabled={busy || row !== null} aria-label={`Edit equipment row ${i + 1}`}
                          onClick={() => { setEditingIndex(i); setRow(entry.cells) }}>Edit</Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          ) : <Typography>No equipment entries for this registration yet.</Typography>}
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1}>
            <TextField label="New column name" size="small" value={column}
              disabled={busy || row !== null || draft.columns.length >= 64}
              inputProps={{ maxLength: 120 }} onChange={(e) => setColumn(e.target.value)} />
            <Button onClick={addColumn} disabled={busy || row !== null || !column.trim() || draft.columns.length >= 64}>
              Add column
            </Button>
          </Stack>
          {row && (
            <Box>
              <Stack spacing={1}>
                {row.map((value, index) => (
                  <TextField key={index} size="small" label={name(index)} value={value === null ? '' : String(value)}
                    inputProps={{ maxLength: 2048 }}
                    onChange={(e) => setRow(row.map((cell, i) => i === index ? e.target.value || null : cell))} />
                ))}
                <Stack direction="row" spacing={1}>
                  <Button onClick={keepRow} disabled={!row.some((value) => value !== null && String(value).trim())}>Keep row</Button>
                  <Button onClick={() => { setRow(null); setEditingIndex(null) }}>Cancel row</Button>
                </Stack>
              </Stack>
            </Box>
          )}
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1}>
            <Button disabled={busy || row !== null || draft.rows.length >= 1000}
              onClick={() => setRow(draft.columns.map(() => null))}>Add equipment row</Button>
            <Button variant="contained" disabled={busy || !dirty || row !== null}
              onClick={() => save(draft, record?.revision ?? 0)}>Save inventory</Button>
          </Stack>
        </Stack>
      </CardContent>
    </Card>
  )
}
