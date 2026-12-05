/** Run with the PPLLaVA paper: exercise its first-page vertical arXiv stamp. */
async function verifyMarginStamp({ attachment, session, adapter, reader, result }) {
  const annotation = await Zotero.Annotations.saveFromJSON(attachment, {
    key: Zotero.DataObjectUtilities.generateKey(), type: "highlight", color: "#5fb236",
    text: "Stamp margin regression", comment: "左侧批注应靠近正文，忽略边缘的 arXiv 标记。",
    pageLabel: "1", sortIndex: "00000|000100|00000",
    position: { pageIndex: 0, rects: [[145, 450, 235, 464]] },
  });
  reader.navigate({ pageIndex: 0 });
  let card, handle;
  for (let i = 0; i < 200; i++) {
    await session.refresh(true);
    handle = adapter.page(0);
    card = adapter.document().querySelector(`.zmc-card[data-annotation-key="${annotation.key}"]`);
    if (handle && card && card.closest(".zmc-margin-column")?.dataset.placement === "overhang") break;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  if (!handle || !card) throw new Error("Missing first-page stamp test card");
  const pdfWindow = reader._internalReader._primaryView._iframeWindow;
  const labels = JSON.parse(await pdfWindow.eval(`(async () => {
    const page = PDFViewerApplication.pdfViewer.getPageView(0).pdfPage;
    const text = await page.getTextContent();
    return JSON.stringify(text.items.filter((item) => /^\\s*arxiv\\s*:/i.test(item.str))
      .map((item) => ({ text: item.str, transform: item.transform })));
  })()`));
  if (!labels.length) throw new Error("Test PDF does not contain an arXiv identifier");
  const page = handle.element.getBoundingClientRect();
  const bounds = card.getBoundingClientRect();
  result.stampMargin = {
    labels, side: card.classList.contains("zmc-card-left") ? "left" : "right",
    paperLeft: page.left, cardRight: bounds.right,
    innerEdgeFraction: (bounds.right - page.left) / page.width,
    placement: card.closest(".zmc-margin-column").dataset.placement,
  };
  if (result.stampMargin.side !== "left" || result.stampMargin.innerEdgeFraction < 0.12) {
    throw new Error("Vertical arXiv stamp still pushes the left card outside the paper");
  }
}
