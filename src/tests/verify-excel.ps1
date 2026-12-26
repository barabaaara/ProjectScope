$ErrorActionPreference = 'Stop'
$base = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '../artifacts/動作 確認')).Path
$dest = [System.IO.Directory]::CreateDirectory((Join-Path $PSScriptRoot '../artifacts/tmp/pdfs')).FullName
$excel = New-Object -ComObject Excel.Application
try {
    $excel.Visible = $false
    $excel.DisplayAlerts = $false
    $excel.AutomationSecurity = 3
    $excel.EnableEvents = $false
    Write-Output ("Excel {0} build {1}" -f $excel.Version,$excel.Build)
    foreach ($paper in @('A4','A3')) {
        $book = $excel.Workbooks.Open((Join-Path $base "$paper.xlsx"),0,$true)
        try {
            $gantt = $book.Worksheets.Item(2)
            $list = $book.Worksheets.Item(3)
            if ($book.RepairMode -or $book.Worksheets.Count -ne 4 -or $gantt.Shapes.Count -ne 3 -or $list.UsedRange.Rows.Count -ne 107) { throw 'Unexpected workbook layout' }
            $first = $gantt.Cells.Item(6,1).Value2
            $list.Range('A5:AB107').Sort($list.Range('A5'),2)
            if ($gantt.Cells.Item(6,1).Value2 -ne $first -or $list.Cells.Item(5,1).Value2 -eq $first) { throw 'Sort did not stay on the list' }
            foreach ($i in 1..3) {
                $shape = $gantt.Shapes.Item($i)
                $start = 6 + 40 * ($i-1)
                if ([math]::Abs($shape.Top - $gantt.Cells.Item($start,11).Top) -gt 0.1) { throw 'Anchor mismatch' }
                Write-Output ("{0} shape {1} row {2} top {3} height {4} width {5}" -f $paper,$i,$start,$shape.Top,$shape.Height,$shape.Width)
            }
            Write-Output ("{0} repair {1} paper {2} title {3} area {4}" -f $paper,$book.RepairMode,$gantt.PageSetup.PaperSize,$gantt.PageSetup.PrintTitleRows,$gantt.PageSetup.PrintArea)
            $gantt.ExportAsFixedFormat(0,(Join-Path $dest "$paper.pdf"))
        } finally { $book.Close($false) }
    }
} finally {
    $excel.Quit()
    [void][System.Runtime.InteropServices.Marshal]::FinalReleaseComObject($excel)
}
