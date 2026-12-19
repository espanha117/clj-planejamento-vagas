/* =========================================================================
 * export.js — Exportação de relatórios em PDF (jsPDF + AutoTable) e
 * Excel (SheetJS). As bibliotecas ficam na pasta /lib (funciona offline).
 *
 * Recebe o objeto montado por buildReport() em script.js:
 * { course, scenario, rows (cursistas), summary, groups, parishRows,
 *   organization, montagem, coordinator, team, generatedAt }
 * ========================================================================= */
(function (global) {
  'use strict';

  function statusText(diff) {
    if (diff === 0) return 'Meta atingida';
    return diff > 0 ? `Faltam ${diff}` : `Excedeu ${Math.abs(diff)}`;
  }

  function fileBase(report) {
    const c = report.course;
    const stamp = new Date().toISOString().slice(0, 10);
    return UI.safeFilename('CLJ', c.name, c.edition, report.scenario.name, stamp);
  }

  /** Linhas do quadro "Montagem geral": [rótulo, masc, fem, total, tipo]. */
  function montagemLines(report) {
    const m = report.montagem;
    const out = [];
    ['interna', 'externa'].forEach(area => {
      out.push([area === 'interna' ? 'INTERNA' : 'EXTERNA', '', '', '', 'section']);
      m.groups.filter(g => g.area === area).forEach(g => out.push([g.label, g.boys, g.girls, g.total, '']));
      out.push(['Organização', m.org[area].boys, m.org[area].girls, m.org[area].total, '']);
      out.push([area === 'interna' ? 'Total da interna' : 'Total da externa', m[area].boys, m[area].girls, m[area].total, 'subtotal']);
    });
    return out;
  }

  /* ------------------------------ PDF ------------------------------ */
  function exportPdf(report) {
    if (!global.jspdf || !global.jspdf.jsPDF) {
      throw new Error('Biblioteca de PDF não carregada. Verifique se a pasta "lib" está junto do index.html.');
    }
    const { jsPDF } = global.jspdf;
    const doc = new jsPDF({ unit: 'mm', format: 'a4' });
    if (typeof doc.autoTable !== 'function') throw new Error('Plugin de tabelas do PDF não carregado.');

    const c = report.course, s = report.scenario, sum = report.summary, m = report.montagem;
    const W = doc.internal.pageSize.getWidth();
    const H = doc.internal.pageSize.getHeight();
    const M = 14;
    const dark = [30, 41, 59], muted = [100, 116, 139], accent = [47, 93, 138], line = [226, 232, 240], soft = [241, 245, 249];
    const baseStyles = { font: 'helvetica', fontSize: 9, cellPadding: 1.8, lineColor: line, lineWidth: 0.2, textColor: dark };

    // Cabeçalho
    doc.setFillColor(...accent);
    doc.rect(0, 0, W, 4, 'F');
    doc.setTextColor(...muted);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.text('CLJ - Curso de Liderança Juvenil  |  Montagem do curso', M, 13);
    doc.setTextColor(...dark);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(18);
    const titleLines = doc.splitTextToSize(c.name + (c.edition ? ` - ${c.edition}` : ''), W - 2 * M);
    doc.text(titleLines, M, 22);
    let y = 22 + (titleLines.length - 1) * 7;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.setTextColor(...muted);
    const sub = [`Cenário: ${s.name}`];
    if (c.date) sub.push(`Data prevista: ${UI.dateBR(c.date)}`);
    if (report.coordinator) sub.push(`Coordenação: ${report.coordinator}`);
    doc.text(doc.splitTextToSize(sub.join('     '), W - 2 * M), M, y + 7);
    y += 13;

    // Indicadores
    const boxes = [
      ['Meta de cursistas', sum.target.goal],
      ['Cursistas distribuídos', sum.total],
      ['Situação dos cursistas', statusText(sum.remaining)],
      ['Equipe interna', m.interna.total],
      ['Equipe externa', m.externa.total],
      ['Total do CLJ', m.total.total]
    ];
    const cols = 3, gap = 3;
    const bw = (W - 2 * M - gap * (cols - 1)) / cols, bh = 14;
    boxes.forEach((b, i) => {
      const x = M + (i % cols) * (bw + gap);
      const by = y + Math.floor(i / cols) * (bh + gap);
      doc.setDrawColor(...line);
      doc.setFillColor(248, 250, 252);
      doc.roundedRect(x, by, bw, bh, 1.5, 1.5, 'FD');
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(...muted);
      doc.text(b[0].toUpperCase(), x + 3, by + 5);
      doc.setFontSize(12);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(...dark);
      doc.text(typeof b[1] === 'number' ? UI.num(b[1]) : String(b[1]), x + 3, by + 11);
    });
    y += 2 * bh + gap + 8;

    const heading = (text, yy) => {
      if (yy > H - 40) { doc.addPage(); yy = 20; }
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(11);
      doc.setTextColor(...dark);
      doc.text(text, M, yy);
      return yy + 2.5;
    };
    const after = () => doc.lastAutoTable.finalY + 9;

    // Montagem geral
    y = heading('Montagem geral', y);
    const mLines = montagemLines(report);
    doc.autoTable({
      startY: y, margin: { left: M, right: M, bottom: 16 },
      head: [['Grupo', 'Masc.', 'Fem.', 'Total']],
      body: mLines.map(l => [l[0], l[4] === 'section' ? '' : UI.num(l[1]), l[4] === 'section' ? '' : UI.num(l[2]), l[4] === 'section' ? '' : UI.num(l[3])]),
      foot: [['TOTAL DO CLJ', UI.num(m.total.boys), UI.num(m.total.girls), UI.num(m.total.total)]],
      theme: 'grid', styles: baseStyles,
      headStyles: { fillColor: accent, textColor: 255, fontStyle: 'bold' },
      footStyles: { fillColor: soft, textColor: dark, fontStyle: 'bold' },
      columnStyles: { 1: { halign: 'right', cellWidth: 24 }, 2: { halign: 'right', cellWidth: 24 }, 3: { halign: 'right', cellWidth: 24, fontStyle: 'bold' } },
      didParseCell: d => {
        if (d.section !== 'body') { if (d.column.index > 0) d.cell.styles.halign = 'right'; return; }
        const kind = mLines[d.row.index][4];
        if (kind === 'section') { d.cell.styles.fillColor = [234, 241, 248]; d.cell.styles.fontStyle = 'bold'; d.cell.styles.textColor = accent; }
        if (kind === 'subtotal') { d.cell.styles.fontStyle = 'bold'; d.cell.styles.fillColor = [248, 250, 252]; }
      }
    });
    y = after();

    // Por paróquia (todos os grupos)
    y = heading('Por paróquia', y);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(...muted);
    doc.text(`M = masculino, F = feminino. A organização (${m.org.total.total}) não é por paróquia e aparece separada.`, M, y + 2);
    y += 4;
    const groups = report.groups;
    const head1 = [{ content: 'Paróquia', rowSpan: 2 }].concat(groups.map(g => ({ content: g.short, colSpan: 2, styles: { halign: 'center' } })), [{ content: 'Total', rowSpan: 2, styles: { halign: 'right' } }]);
    const head2 = [].concat(...groups.map(() => ['M', 'F']));
    doc.autoTable({
      startY: y, margin: { left: M, right: M, top: 16, bottom: 16 },
      head: [head1, head2],
      body: report.parishRows.length
        ? report.parishRows.map(r => [r.name + (r.flag ? ` (${r.flag})` : '')].concat(...groups.map(g => [r.values[g.key].boys, r.values[g.key].girls]), [r.total]))
        : [[{ content: 'Nenhuma paróquia participante', colSpan: groups.length * 2 + 2 }]],
      foot: [['TOTAL'].concat(...m.groups.map(g => [g.boys, g.girls]), [m.groups.reduce((a, g) => a + g.total, 0)])],
      theme: 'grid',
      styles: Object.assign({}, baseStyles, { fontSize: 8, cellPadding: 1.4 }),
      headStyles: { fillColor: accent, textColor: 255, fontStyle: 'bold', halign: 'right' },
      footStyles: { fillColor: soft, textColor: dark, fontStyle: 'bold', halign: 'right' },
      columnStyles: { 0: { halign: 'left', cellWidth: 'auto' } },
      didParseCell: d => {
        if (d.column.index > 0 && d.section === 'body') d.cell.styles.halign = 'right';
        if (d.column.index === 0) d.cell.styles.halign = 'left';
        if (d.section === 'body' && d.column.index === groups.length * 2 + 1) d.cell.styles.fontStyle = 'bold';
        if (d.section === 'body' && d.column.index > 0 && d.column.index % 2 === 1 && d.column.index < groups.length * 2 + 1) d.cell.styles.lineWidth = { left: 0.5, right: 0.2, top: 0.2, bottom: 0.2 };
      }
    });
    y = after();

    // Organização
    y = heading('Organização', y);
    doc.autoTable({
      startY: y, margin: { left: M, right: M, bottom: 16 },
      head: [['Função', 'Área', 'Homens', 'Mulheres', 'Total']],
      body: report.organization.length
        ? report.organization.map(o => [o.name, o.area === 'externa' ? 'Externa' : 'Interna', o.boys, o.girls, o.boys + o.girls])
        : [[{ content: 'Nenhuma função', colSpan: 5 }]],
      foot: [[{ content: 'TOTAL', colSpan: 2 }, m.org.total.boys, m.org.total.girls, m.org.total.total]],
      theme: 'grid', styles: baseStyles,
      headStyles: { fillColor: soft, textColor: dark, fontStyle: 'bold' },
      footStyles: { fillColor: soft, textColor: dark, fontStyle: 'bold' },
      columnStyles: { 2: { halign: 'right', cellWidth: 24 }, 3: { halign: 'right', cellWidth: 24 }, 4: { halign: 'right', cellWidth: 24, fontStyle: 'bold' } },
      didParseCell: d => { if (d.section !== 'body' && d.column.index >= 2) d.cell.styles.halign = 'right'; }
    });
    y = after();

    // Equipe (só os nomes preenchidos)
    if (report.team.length) {
      y = heading('Equipe', y);
      doc.autoTable({
        startY: y, margin: { left: M, right: M, bottom: 16 },
        head: [['Cargo', 'Nome']],
        body: report.team.map(t => [t.role, t.name]),
        theme: 'grid', styles: baseStyles,
        headStyles: { fillColor: soft, textColor: dark, fontStyle: 'bold' }
      });
      y = after();
    }

    if (s.notes || c.notes) {
      y = heading('Observações', y);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9.5);
      doc.setTextColor(...muted);
      doc.text(doc.splitTextToSize([c.notes, s.notes].filter(Boolean).join('\n'), W - 2 * M), M, y + 3);
    }

    // Rodapé em todas as páginas
    const pages = doc.getNumberOfPages();
    for (let p = 1; p <= pages; p++) {
      doc.setPage(p);
      doc.setDrawColor(...line);
      doc.line(M, H - 11, W - M, H - 11);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(...muted);
      doc.text(`Relatório gerado em ${UI.dateTimeBR(report.generatedAt)}`, M, H - 6.5);
      doc.text(`Página ${p} de ${pages}`, W - M, H - 6.5, { align: 'right' });
    }

    doc.save(fileBase(report) + '.pdf');
  }

  /* ------------------------------ Excel ------------------------------ */
  function exportExcel(report) {
    if (!global.XLSX) throw new Error('Biblioteca de Excel não carregada. Verifique se a pasta "lib" está junto do index.html.');
    const X = global.XLSX;
    const c = report.course, s = report.scenario, sum = report.summary, m = report.montagem;
    const groups = report.groups;
    const col = i => X.utils.encode_col(i);
    const f = (formula, value) => ({ t: 'n', v: value, f: formula });

    /* Aba 1: Montagem (todos os grupos por paróquia, como na planilha) */
    const aoa = [
      [`${c.name}${c.edition ? ` - ${c.edition}` : ''} - MONTAGEM`],
      ['Cenário', s.name],
      ['Coordenação', report.coordinator || ''],
      ['Gerado em', UI.dateTimeBR(report.generatedAt)],
      [],
      ['Paróquia'].concat(...groups.map(g => [`${g.short} - ${g.m}`, `${g.short} - ${g.f}`]), ['Total'])
    ];
    const first = aoa.length + 1;
    const lastCol = groups.length * 2 + 1;
    report.parishRows.forEach((r, i) => {
      const line = first + i;
      aoa.push([r.name + (r.flag ? ` (${r.flag})` : '')]
        .concat(...groups.map(g => [r.values[g.key].boys, r.values[g.key].girls]),
          [f(`SUM(B${line}:${col(lastCol - 1)}${line})`, r.total)]));
    });
    const last = first + report.parishRows.length - 1;
    const sumCol = (ci, value) => (report.parishRows.length ? f(`SUM(${col(ci)}${first}:${col(ci)}${last})`, value) : 0);
    aoa.push(['TOTAL'].concat(...m.groups.map((g, gi) => [sumCol(1 + gi * 2, g.boys), sumCol(2 + gi * 2, g.girls)]),
      [sumCol(lastCol, m.groups.reduce((a, g) => a + g.total, 0))]));

    // Organização
    aoa.push([], ['ORGANIZAÇÃO'], ['Função', 'Área', 'Homens', 'Mulheres', 'Total']);
    const orgFirst = aoa.length + 1;
    report.organization.forEach((o, i) => {
      const line = orgFirst + i;
      aoa.push([o.name, o.area === 'externa' ? 'Externa' : 'Interna', o.boys, o.girls, f(`C${line}+D${line}`, o.boys + o.girls)]);
    });
    const orgLast = orgFirst + report.organization.length - 1;
    aoa.push(report.organization.length
      ? ['TOTAL', '', f(`SUM(C${orgFirst}:C${orgLast})`, m.org.total.boys), f(`SUM(D${orgFirst}:D${orgLast})`, m.org.total.girls), f(`SUM(E${orgFirst}:E${orgLast})`, m.org.total.total)]
      : ['TOTAL', '', 0, 0, 0]);

    // Resumo interna / externa
    aoa.push([], ['RESUMO', 'Masc.', 'Fem.', 'Total']);
    montagemLines(report).forEach(l => aoa.push(l[4] === 'section' ? [l[0]] : [l[0], l[1], l[2], l[3]]));
    aoa.push(['TOTAL DO CLJ', m.total.boys, m.total.girls, m.total.total]);

    const ws1 = X.utils.aoa_to_sheet(aoa);
    ws1['!cols'] = [{ wch: 40 }].concat(groups.map(() => [{ wch: 13 }, { wch: 13 }]).flat(), [{ wch: 9 }]);
    ws1['!merges'] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: lastCol } }];

    /* Aba 2: Cursistas (com meta) */
    const cHead = [
      ['Cursistas - distribuição de vagas'],
      ['Curso', c.name + (c.edition ? ` - ${c.edition}` : '')],
      ['Cenário', s.name],
      [],
      ['Paróquia', 'Cidade', 'Meninos', 'Meninas', 'Total', 'Observação']
    ];
    const cFirst = cHead.length + 1;
    const cRows = report.rows.map((r, i) => {
      const line = cFirst + i;
      return [r.name, r.city || '', r.boys, r.girls, f(`C${line}+D${line}`, r.total), r.flag || ''];
    });
    const cLast = cFirst + cRows.length - 1;
    const cTotal = cRows.length
      ? ['TOTAL', '', f(`SUM(C${cFirst}:C${cLast})`, sum.boys), f(`SUM(D${cFirst}:D${cLast})`, sum.girls), f(`SUM(E${cFirst}:E${cLast})`, sum.total), '']
      : ['TOTAL', '', 0, 0, 0, ''];
    const ws2 = X.utils.aoa_to_sheet(cHead.concat(cRows, [cTotal, [],
      ['Meta', '', sum.target.boys, sum.target.girls, sum.target.goal],
      ['Restante', '', sum.remainingBoys, sum.remainingGirls, sum.remaining, statusText(sum.remaining)]]));
    ws2['!cols'] = [{ wch: 40 }, { wch: 22 }, { wch: 10 }, { wch: 10 }, { wch: 10 }, { wch: 18 }];

    const wb = X.utils.book_new();
    X.utils.book_append_sheet(wb, ws1, 'Montagem');
    X.utils.book_append_sheet(wb, ws2, 'Cursistas');

    /* Aba 3: Equipe (se houver nomes) */
    if (report.team.length) {
      const ws3 = X.utils.aoa_to_sheet([['Equipe'], [], ['Seção', 'Cargo', 'Nome']].concat(report.team.map(t => [t.section, t.role, t.name])));
      ws3['!cols'] = [{ wch: 28 }, { wch: 34 }, { wch: 36 }];
      X.utils.book_append_sheet(wb, ws3, 'Equipe');
    }

    X.writeFile(wb, fileBase(report) + '.xlsx');
  }

  global.Exporter = { exportPdf, exportExcel };
})(window);
