window.SplitReceipt = (() => {
  const SAMPLES = {
    restaurant: `BISTRO LUMIERE
2026-12-07
2x Truffle Rigatoni 44.00
Crispy Calamari 16.00
Wood-Fired Margherita 22.00
2x Yuzu Spritz 18.00
Subtotal 100.00
Tax 8.40
Tip 18.00
Total 126.40`,
    grocery: `TRADER MARKET FRESH
2026-12-06
Organic Avocados 6.50
Sourdough Loaf 5.25
2x Oat Milk Barista 9.00
Wild Salmon Fillet 24.75
Sparkling Water 12pk 8.50
Olive Oil Reserve 16.50
Paper Towels 14.00
Total 84.50`,
    bar: `SKYLINE ROOFTOP LOUNGE
2026-12-05
2x Espresso Martini €28.00
Craft IPA Pitcher €24.00
Loaded Nachos €18.00
Service Charge €10.00
Tax €12.00
Total €92.00`
  };

  function getSample(key) {
    return SAMPLES[key] || "";
  }

  /**
   * Reads an uploaded file:
   * - If .txt, reads raw receipt text directly.
   * - If image/*, shows live preview and extracts filename/synthetic receipt hints or lets user run/edit OCR text.
   */
  function handleFileUpload(file, onResult) {
    if (!file) return;
    if (file.type.startsWith("text/") || file.name.toLowerCase().endsWith(".txt")) {
      const reader = new FileReader();
      reader.onload = () => onResult({ imageData: "", text: String(reader.result || "") });
      reader.readAsText(file);
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || "");
      // Generate clean baseline receipt scaffold from image dimensions & filename if user uploads a photo
      const img = new Image();
      img.onload = () => {
        const cleanTitle = file.name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").trim() || "Photo Receipt";
        const defaultTemplate = `${cleanTitle.toUpperCase()}\n${new Date().toISOString().slice(0, 10)}\nShared Item 1 24.00\nShared Item 2 18.50\nTax 3.50\nTip 7.50`;
        onResult({ imageData: dataUrl, text: defaultTemplate });
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  }

  return { getSample, handleFileUpload };
})();
