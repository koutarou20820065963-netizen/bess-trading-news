// index.js
require('dotenv').config();
const express = require('express');

const app = express();
const PORT = 3000;
const NEWS_API_KEY = process.env.NEWS_API_KEY;

// 静的ファイル（public フォルダ）を配信
app.use(express.static('public'));

// 直近X日分だけ取る
function getDateRangeParams(days = 30) {
  const now = new Date();
  const from = new Date();
  from.setDate(now.getDate() - days);

  const toStr = now.toISOString().split('T')[0];
  const fromStr = from.toISOString().split('T')[0];

  return `from=${fromStr}&to=${toStr}`;
}

// カテゴリ & 言語で「ベースのキーワード」を決める
function buildBaseQuery(category, lang) {
  if (category === 'bess') {
    if (lang === 'ja') {
      // 日本語キーワード + 英語キーワード両方
      return '蓄電池 OR "定置用蓄電池" OR "蓄電システム" OR BESS OR "battery energy storage" OR "grid-scale battery"';
    } else {
      // 英語モード
      return 'BESS OR "battery energy storage" OR "grid-scale battery"';
    }
  } else {
    // 総合商社
    if (lang === 'ja') {
      return '"三菱商事" OR "三井物産" OR "伊藤忠商事" OR "丸紅" OR "双日" OR "豊田通商" OR ' +
             '"Mitsubishi Corporation" OR "Mitsui & Co." OR ITOCHU OR Marubeni OR Sojitz OR "Toyota Tsusho"';
    } else {
      return '"Mitsubishi Corporation" OR "Mitsui & Co." OR ITOCHU OR Marubeni OR Sojitz OR "Toyota Tsusho"';
    }
  }
}

// 日本語（ひらがな / カタカナ / 漢字）が含まれている記事だけを残す
function filterJapaneseArticles(articles) {
  const jpRegex = /[一-龯ぁ-んァ-ン]/;
  return (articles || []).filter((a) => {
    const text = (a.title || '') + (a.description || '');
    return jpRegex.test(text);
  });
}

// キーワードでローカル絞り込み
function filterByUserQuery(articles, userQuery) {
  if (!userQuery) return articles;

  const q = userQuery.toLowerCase();
  const filtered = (articles || []).filter((a) => {
    const text = ((a.title || '') + ' ' + (a.description || '')).toLowerCase();
    return text.includes(q);
  });

  // 0件になったら元のリストを返す（完全に消えちゃうのを防ぐ）
  return filtered.length > 0 ? filtered : articles;
}

// 共通ニュースAPI
// 例: /api/news?category=bess&lang=ja&q=再エネ&range=30
app.get('/api/news', async (req, res) => {
  try {
    const category = req.query.category === 'trading' ? 'trading' : 'bess';
    const lang = req.query.lang === 'en' ? 'en' : 'ja'; // デフォルト ja
    const userQuery = (req.query.q || '').trim();
    const rangeParam = parseInt(req.query.range || '30', 10);

    // range は 7 / 30 / 90 のいずれかに丸める
    let rangeDays = 30;
    if (rangeParam <= 7) rangeDays = 7;
    else if (rangeParam <= 30) rangeDays = 30;
    else rangeDays = 90;

    const dateRange = getDateRangeParams(rangeDays);
    const baseQuery = buildBaseQuery(category, lang);
    const encodedQ = encodeURIComponent(baseQuery);

    // NewsAPI には「ベース条件」だけ投げる（ユーザーのキーワードはローカル絞り込みに使う）
    const sortBy = 'publishedAt';

    // NewsAPI は language=ja をサポートしていないので、
    // 英語モードのときだけ language=en を付ける
    const languageParam = lang === 'en' ? '&language=en' : '';

    // pageSize を 80 にして量を増やす（最大100）
    const url =
      `https://newsapi.org/v2/everything` +
      `?q=${encodedQ}&${dateRange}${languageParam}&sortBy=${sortBy}&pageSize=80&apiKey=${NEWS_API_KEY}`;

    console.log('Request URL:', url);

    const response = await fetch(url);
    const data = await response.json();

    let articles = data.articles || [];

    // 日本語モードのときは「日本語文字が含まれる記事」に絞る
    if (lang === 'ja') {
      articles = filterJapaneseArticles(articles);
    }

    // さらにユーザーキーワードでローカル絞り込み
    if (userQuery) {
      articles = filterByUserQuery(articles, userQuery);
    }

    console.log(
      'status:', data.status,
      'raw total:', data.totalResults,
      'after filters:', articles.length,
      'rangeDays:', rangeDays
    );

    res.json({
      ...data,
      totalResults: articles.length,
      articles,
      rangeDays,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'failed to fetch news' });
  }
});

app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});
