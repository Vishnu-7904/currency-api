import express from 'express';
import axios from 'axios';

// --- 1. SETUP ---
const app = express();
const PORT = process.env.PORT || 3000;

// Our in-memory cache
const cache = {
  quotes: null,
  average: null,
  slippage: null,
  lastFetched: null,
};

// --- 2. DATA FETCHING (Our 3 Sources) ---

function parsePrice(priceString) {
  if (typeof priceString === 'number') {
    return priceString;
  }
  if (typeof priceString !== 'string') {
    return null;
  }
  const cleanNumber = priceString
    .replace(/\$/g, '')
    .replace(/\./g, '') 
    .replace(/,/g, '.'); 
  
  const parsed = parseFloat(cleanNumber);
  return isNaN(parsed) ? null : parsed;
}

/**
 * Source 1: Dólar Blue (from DolarApi.com)
 * Simulates: https://www.dolarhoy.com
 */
async function getBlueQuote() {
  try {
    const url = 'https://dolarapi.com/v1/dolares/blue';
    const response = await axios.get(url);
    const data = response.data;
    
    if (!data.compra || !data.venta) return null;

    return {
      buy_price: parsePrice(data.compra),
      sell_price: parsePrice(data.venta),
      source: 'Dolar Blue (dolarapi.com)', // Source is clearer
    };
  } catch (error) {
    console.error('Error fetching Dolar Blue:', error.message);
    return null;
  }
}

/**
 * Source 2: Dólar MEP (from DolarApi.com)
 * Simulates: https://www.ambito.com/contenidos/dolar.html
 */
async function getMEPQuote() {
  try {
    const url = 'https://dolarapi.com/v1/dolares/bolsa'; // "Bolsa" is MEP
    const response = await axios.get(url);
    const data = response.data;
    
    if (!data.compra || !data.venta) return null;

    return {
      buy_price: parsePrice(data.compra),
      sell_price: parsePrice(data.venta),
      source: 'Dolar MEP (dolarapi.com)',
    };
  } catch (error) {
    console.error('Error fetching Dolar MEP:', error.message);
    return null;
  }
}

/**
 * Source 3: Dólar CCL (from DolarApi.com)
 * Simulates: https://www.cronista.com/MercadosOnline/moneda.html?id=ARSB
 */
async function getCCLQuote() {
  try {
    // --- THIS IS THE FIX ---
    // The correct endpoint is 'contadoconliqui'
    const url = 'https://dolarapi.com/v1/dolares/contadoconliqui';
    // --- END OF FIX ---

    const response = await axios.get(url);
    const data = response.data;
    
    if (!data.compra || !data.venta) return null;

    return {
      buy_price: parsePrice(data.compra),
      sell_price: parsePrice(data.venta),
      source: 'Dolar CCL (dolarapi.com)',
    };
  } catch (error) {
    console.error('Error fetching Dolar CCL:', error.message);
    return null;
  }
}


/**
 * Main function to get all data, run calculations, and manage the cache.
 */
async function getCurrencyData() {
  const now = Date.now();
  
  // Check if cache is fresh (less than 60 seconds old)
  if (cache.lastFetched && (now - cache.lastFetched) < 60000) {
    console.log('Serving from CACHE');
    return cache;
  }
  
  console.log('Fetching FRESH data...');

  const results = await Promise.allSettled([
    getBlueQuote(),
    getMEPQuote(),
    getCCLQuote(),
  ]);

  // Filter out any failed requests (null values)
  const quotes = results
    .filter(res => res.status === 'fulfilled' && res.value)
    .map(res => res.value);

  // If all sources fail, return the old cache (if it exists)
  if (quotes.length === 0 && cache.quotes) {
    console.warn("All data sources failed. Serving stale data from cache.");
    return cache; 
  }
  if (quotes.length === 0) {
    console.error("All data sources failed and cache is empty.");
    return { quotes: [], average: {}, slippage: [], lastFetched: null };
  }

  // Calculate Average
  const sumBuy = quotes.reduce((acc, q) => acc + (q.buy_price || 0), 0);
  const sumSell = quotes.reduce((acc, q) => acc + (q.sell_price || 0), 0);
  // Filter out null/0 prices before calculating count for average
  const validBuyPrices = quotes.filter(q => q.buy_price !== null && q.buy_price > 0);
  const validSellPrices = quotes.filter(q => q.sell_price !== null && q.sell_price > 0);

  const avgBuy = sumBuy / validBuyPrices.length;
  const avgSell = sumSell / validSellPrices.length;

  const average = {
    average_buy_price: parseFloat(avgBuy.toFixed(2)),
    average_sell_price: parseFloat(avgSell.toFixed(2)),
  };

  // Calculate Slippage
  const slippage = quotes.map(q => {
    // Handle null prices to avoid "NaN"
    const buySlippage = (q.buy_price && avgBuy) ? (q.buy_price - avgBuy) / avgBuy : 0;
    const sellSlippage = (q.sell_price && avgSell) ? (q.sell_price - avgSell) / avgSell : 0;
    
    return {
      buy_price_slippage: parseFloat(buySlippage.toFixed(4)),
      sell_price_slippage: parseFloat(sellSlippage.toFixed(4)),
      source: q.source,
    };
  });

  // Update the cache
  cache.quotes = quotes;
  cache.average = average;
  cache.slippage = slippage;
  cache.lastFetched = now;

  return cache;
}

// --- 3. API ENDPOINTS ---

app.get('/quotes', async (req, res) => {
  try {
    const data = await getCurrencyData();
    res.json(data.quotes);
  } catch (error) {
    res.status(500).json({ error: 'Failed to retrieve quotes' });
  }
});

app.get('/average', async (req, res) => {
  try {
    const data = await getCurrencyData();
    res.json(data.average);
  } catch (error) {
    res.status(500).json({ error: 'Failed to retrieve average' });
  }
});

app.get('/slippage', async (req, res) => {
  try {
    const data = await getCurrencyData();
    res.json(data.slippage);
  } catch (error) {
    res.status(500).json({ error: 'Failed to retrieve slippage' });
  }
});

app.get('/', (req, res) => {
  res.send('Currency API is running! Try /quotes, /average, or /slippage');
});

app.listen(PORT, () => {
  console.log(`Server listening on http://localhost:${PORT}`);
});