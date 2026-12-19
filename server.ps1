param(
    [int]$Port = 8080
)

$ErrorActionPreference = "Stop"
$PublicDir = Join-Path $PSScriptRoot "public"

$csharpCode = @'
using System;
using System.Collections.Generic;
using System.IO;
using System.Net;
using System.Net.Http;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using System.Web;
using System.Web.Script.Serialization;

public class MangaCosmicServer
{
    private static readonly HttpClient http = CreateHttpClient();
    private static readonly HttpClient aniListHttp = CreateAniListClient();
    private static readonly Dictionary<string, string> aniListGenres = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase)
    {
        { "Action", "Action" },
        { "Adventure", "Adventure" },
        { "Comedy", "Comedy" },
        { "Drama", "Drama" },
        { "Ecchi", "Ecchi" },
        { "Fantasy", "Fantasy" },
        { "Hentai", "Hentai" },
        { "Horror", "Horror" },
        { "Mahou Shoujo", "Mahou Shoujo" },
        { "Mecha", "Mecha" },
        { "Music", "Music" },
        { "Mystery", "Mystery" },
        { "Psychological", "Psychological" },
        { "Romance", "Romance" },
        { "Sci-Fi", "Sci-Fi" },
        { "Slice of Life", "Slice of Life" },
        { "Sports", "Sports" },
        { "Supernatural", "Supernatural" },
        { "Thriller", "Thriller" }
    };
    private static readonly object cacheLock = new object();
    private static readonly Dictionary<string, CachedValue> aniListCache = new Dictionary<string, CachedValue>();
    private readonly string publicDir;
    private readonly HttpListener listener;

    private class CachedValue
    {
        public DateTime ExpiresAt;
        public object Value;
    }

    private static HttpClient CreateHttpClient()
    {
        ServicePointManager.SecurityProtocol = SecurityProtocolType.Tls12 | (SecurityProtocolType)3072;
        var handler = new HttpClientHandler
        {
            AutomaticDecompression = DecompressionMethods.GZip | DecompressionMethods.Deflate,
            AllowAutoRedirect = true
        };
        var client = new HttpClient(handler);
        client.Timeout = TimeSpan.FromSeconds(30);
        client.DefaultRequestHeaders.TryAddWithoutValidation("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36");
        client.DefaultRequestHeaders.TryAddWithoutValidation("Referer", "https://weebcentral.com/");
        client.DefaultRequestHeaders.TryAddWithoutValidation("Accept-Language", "en-US,en;q=0.9");
        return client;
    }

    private static HttpClient CreateAniListClient()
    {
        ServicePointManager.SecurityProtocol = SecurityProtocolType.Tls12 | (SecurityProtocolType)3072;
        var handler = new HttpClientHandler
        {
            AutomaticDecompression = DecompressionMethods.GZip | DecompressionMethods.Deflate,
            AllowAutoRedirect = true
        };
        var client = new HttpClient(handler);
        client.Timeout = TimeSpan.FromSeconds(30);
        client.DefaultRequestHeaders.TryAddWithoutValidation("User-Agent", "MangaCosmic/1.0 (AniList GraphQL client)");
        client.DefaultRequestHeaders.TryAddWithoutValidation("Accept", "application/json");
        return client;
    }

    public MangaCosmicServer(string publicDir, int port)
    {
        this.publicDir = publicDir;
        this.listener = new HttpListener();
        this.listener.Prefixes.Add("http://localhost:" + port + "/");
    }

    public void Start()
    {
        listener.Start();
        Console.WriteLine("MangaCosmic server running at " + string.Join(", ", listener.Prefixes));
        while (listener.IsListening)
        {
            try
            {
                var ctx = listener.GetContext();
                Task.Run(() => HandleRequestAsync(ctx));
            }
            catch (HttpListenerException)
            {
                break;
            }
            catch (Exception ex)
            {
                Console.Error.WriteLine("Accept error: " + ex.Message);
            }
        }
    }

    private async Task HandleRequestAsync(HttpListenerContext ctx)
    {
        var req = ctx.Request;
        var res = ctx.Response;
        try
        {
            string path = req.Url.AbsolutePath;
            res.Headers.Add("X-Content-Type-Options", "nosniff");
            res.Headers.Add("X-Frame-Options", "DENY");
            res.Headers.Add("Referrer-Policy", "strict-origin-when-cross-origin");

            if (path == "/api/home")
            {
                await HandleHomeAsync(res);
                return;
            }
            if (path == "/api/browse")
            {
                await HandleBrowseAsync(req, res);
                return;
            }
            if (path == "/api/characters")
            {
                await HandleCharactersAsync(req, res);
                return;
            }
            if (path == "/api/quick-search")
            {
                await HandleQuickSearchAsync(req, res);
                return;
            }
            if (path == "/api/series")
            {
                await HandleSeriesAsync(req, res);
                return;
            }
            if (path == "/api/chapter")
            {
                await HandleChapterAsync(req, res);
                return;
            }
            if (path == "/api/image")
            {
                await HandleImageProxyAsync(req, res);
                return;
            }

            ServeStatic(path, res);
        }
        catch (Exception ex)
        {
            Console.Error.WriteLine("Request error: " + ex.Message);
            try
            {
                WriteJson(res, 500, new Dictionary<string, object> { { "error", "Internal server error." } });
            }
            catch { }
        }
    }

    private void ServeStatic(string path, HttpListenerResponse res)
    {
        if (path == "/" || string.IsNullOrEmpty(path)) path = "/index.html";
        string rel = path.TrimStart('/').Replace('/', Path.DirectorySeparatorChar);
        string baseDir = Path.GetFullPath(publicDir);
        if (!baseDir.EndsWith(Path.DirectorySeparatorChar.ToString())) baseDir += Path.DirectorySeparatorChar;
        string fullPath = Path.GetFullPath(Path.Combine(baseDir, rel));
        if (!fullPath.StartsWith(baseDir, StringComparison.OrdinalIgnoreCase) || !File.Exists(fullPath))
        {
            fullPath = Path.Combine(baseDir, "index.html");
        }
        if (!File.Exists(fullPath))
        {
            res.StatusCode = 404;
            res.Close();
            return;
        }
        byte[] bytes = File.ReadAllBytes(fullPath);
        res.ContentType = GetMimeType(fullPath);
        res.ContentLength64 = bytes.Length;
        res.OutputStream.Write(bytes, 0, bytes.Length);
        res.Close();
    }

    private static string GetMimeType(string file)
    {
        string ext = Path.GetExtension(file).ToLowerInvariant();
        switch (ext)
        {
            case ".html": return "text/html; charset=utf-8";
            case ".css": return "text/css; charset=utf-8";
            case ".js": return "application/javascript; charset=utf-8";
            case ".json": return "application/json; charset=utf-8";
            case ".svg": return "image/svg+xml";
            case ".png": return "image/png";
            case ".jpg":
            case ".jpeg": return "image/jpeg";
            case ".webp": return "image/webp";
            default: return "application/octet-stream";
        }
    }

    private async Task HandleHomeAsync(HttpListenerResponse res)
    {
        var popTask = GetAniListPageAsync(1, 18, "", "", "", "", new[] { "POPULARITY_DESC" });
        var latestTask = GetAniListPageAsync(1, 18, "", "", "", "", new[] { "UPDATED_AT_DESC" });
        await Task.WhenAll(popTask, latestTask);

        var data = new Dictionary<string, object>
        {
            { "popular", popTask.Result["items"] },
            { "latest", latestTask.Result["items"] }
        };
        WriteJson(res, 200, data);
    }

    private async Task HandleBrowseAsync(HttpListenerRequest req, HttpListenerResponse res)
    {
        var qs = req.QueryString;
        string sort = qs["sort"] ?? "Popularity";
        string offset = qs["offset"] ?? "0";
        string limit = qs["limit"] ?? "24";
        string text = qs["text"] ?? "";
        string tag = qs["tag"] ?? "";
        string status = qs["status"] ?? "";
        string type = qs["type"] ?? "";
        bool trending = string.Equals(qs["view"], "trending", StringComparison.OrdinalIgnoreCase);
        string statusCode = status == "Ongoing" ? "RELEASING" : status == "Complete" ? "FINISHED" : "";
        string country = type == "Manhwa" ? "KR" : type == "Manhua" ? "CN" : type == "Manga" ? "JP" : "";
        string[] sortValues;
        if (trending && sort == "Popularity") sortValues = new[] { "TRENDING_DESC", "POPULARITY_DESC" };
        else if (sort == "Latest Updates") sortValues = new[] { "UPDATED_AT_DESC" };
        else if (sort == "Newest Additions") sortValues = new[] { "ID_DESC" };
        else if (sort == "Alphabetical") sortValues = new[] { "TITLE_ROMAJI" };
        else sortValues = new[] { "POPULARITY_DESC" };

        int page = Math.Max(1, (int)Math.Floor(ParseInt(offset, 0) / (double)Math.Max(1, ParseInt(limit, 24))) + 1);
        int perPage = Math.Max(1, Math.Min(50, ParseInt(limit, 24)));
        var result = await GetAniListPageAsync(page, perPage, text, tag, statusCode, country, sortValues);
        WriteJson(res, 200, result);
    }

    private async Task HandleCharactersAsync(HttpListenerRequest req, HttpListenerResponse res)
    {
        var qs = req.QueryString;
        string offset = qs["offset"] ?? "0";
        string limit = qs["limit"] ?? "24";
        string text = (qs["text"] ?? "").Trim();
        int page = Math.Max(1, (int)Math.Floor(ParseInt(offset, 0) / (double)Math.Max(1, ParseInt(limit, 24))) + 1);
        int perPage = Math.Max(1, Math.Min(50, ParseInt(limit, 24)));

        string query = @"
query ($page: Int, $perPage: Int, $search: String) {
  Page(page: $page, perPage: $perPage) {
    pageInfo { hasNextPage }
    characters(search: $search, sort: FAVOURITES_DESC) {
      id
      name { full native }
      image { large }
      favourites
      siteUrl
      media(sort: POPULARITY_DESC, type: MANGA, perPage: 1) {
        nodes { id title { romaji english } }
      }
    }
  }
}";
        var variables = new Dictionary<string, object>
        {
            { "page", page },
            { "perPage", perPage }
        };
        if (!string.IsNullOrEmpty(text)) variables["search"] = text;

        var root = AsDictionary(await PostAniListAsync(query, variables));
        var data = AsDictionary(root.ContainsKey("data") ? root["data"] : null);
        var pageObj = AsDictionary(data.ContainsKey("Page") ? data["Page"] : null);
        var pageInfo = AsDictionary(pageObj.ContainsKey("pageInfo") ? pageObj["pageInfo"] : null);
        var chars = AsObjectList(pageObj.ContainsKey("characters") ? pageObj["characters"] : null);

        var items = new List<Dictionary<string, object>>();
        foreach (object itemObj in chars)
        {
            var c = AsDictionary(itemObj);
            var name = AsDictionary(c.ContainsKey("name") ? c["name"] : null);
            var img = AsDictionary(c.ContainsKey("image") ? c["image"] : null);
            var media = AsDictionary(c.ContainsKey("media") ? c["media"] : null);
            var nodes = AsObjectList(media.ContainsKey("nodes") ? media["nodes"] : null);
            string mediaId = "";
            string mediaTitle = "";
            if (nodes.Count > 0)
            {
                var m = AsDictionary(nodes[0]);
                mediaId = StringValue(m, "id");
                var mt = AsDictionary(m.ContainsKey("title") ? m["title"] : null);
                mediaTitle = StringValue(mt, "english");
                if (string.IsNullOrWhiteSpace(mediaTitle)) mediaTitle = StringValue(mt, "romaji");
            }

            items.Add(new Dictionary<string, object>
            {
                { "id", StringValue(c, "id") },
                { "name", StringValue(name, "full") },
                { "nativeName", StringValue(name, "native") },
                { "image", StringValue(img, "large") },
                { "favourites", c.ContainsKey("favourites") ? c["favourites"] : 0 },
                { "siteUrl", StringValue(c, "siteUrl") },
                { "mediaId", mediaId },
                { "mediaTitle", mediaTitle }
            });
        }

        WriteJson(res, 200, new Dictionary<string, object>
        {
            { "items", items },
            { "hasNextPage", pageInfo.ContainsKey("hasNextPage") && Convert.ToBoolean(pageInfo["hasNextPage"]) }
        });
    }

    private async Task HandleQuickSearchAsync(HttpListenerRequest req, HttpListenerResponse res)
    {
        string q = req.QueryString["q"] ?? "";
        if (string.IsNullOrWhiteSpace(q))
        {
            WriteJson(res, 200, new Dictionary<string, object> { { "items", new List<object>() } });
            return;
        }
        var result = await GetAniListPageAsync(1, 8, q, "", "", "", new[] { "SEARCH_MATCH", "POPULARITY_DESC" });
        WriteJson(res, 200, result);
    }

    private async Task HandleSeriesAsync(HttpListenerRequest req, HttpListenerResponse res)
    {
        string id = req.QueryString["id"] ?? "";
        string wcId = req.QueryString["wcId"] ?? "";
        if (string.IsNullOrWhiteSpace(id))
        {
            WriteJson(res, 400, new Dictionary<string, object> { { "error", "Missing id" } });
            return;
        }
        Dictionary<string, object> media = await GetAniListMediaAsync(id);
        if (media == null)
        {
            WriteJson(res, 404, new Dictionary<string, object> { { "error", "Manga not found on AniList" } });
            return;
        }

        var titleObject = AsDictionary(media.ContainsKey("title") ? media["title"] : null);
        string title = FirstNonEmpty(StringValue(titleObject, "english"), StringValue(titleObject, "romaji"), StringValue(titleObject, "native"));
        var titleAliases = new List<string>();
        foreach (string alias in new[] { StringValue(titleObject, "english"), StringValue(titleObject, "romaji"), StringValue(titleObject, "native") })
        {
            if (!string.IsNullOrWhiteSpace(alias) && !titleAliases.Contains(alias)) titleAliases.Add(alias);
        }

        string wcSlug = "";
        bool chapterSourceAvailable = false;
        if (string.IsNullOrWhiteSpace(wcId))
        {
            try
            {
                var match = await FindWeebCentralSeriesAsync(titleAliases);
                if (match != null)
                {
                    wcId = StringValue(match, "id");
                    wcSlug = StringValue(match, "slug");
                }
            }
            catch { }
        }
        else
        {
            wcSlug = "series";
        }

        var chapters = new List<Dictionary<string, object>>();
        if (!string.IsNullOrWhiteSpace(wcId))
        {
            try
            {
                string cHtml = await http.GetStringAsync("https://weebcentral.com/series/" + Uri.EscapeDataString(wcId) + "/full-chapter-list");
                var chMatches = Regex.Matches(cHtml, @"<a\s[^>]*href=""(?:https://weebcentral\.com)?/chapters/([^""]+)""[^>]*>([\s\S]*?)</a>", RegexOptions.IgnoreCase);
                foreach (Match cm in chMatches)
                {
                    string chId = cm.Groups[1].Value;
                    string inner = cm.Groups[2].Value;
                    string chTitle = ExtractChapterTitle(inner);
                    string chDate = "";
                    var timeMatch = Regex.Match(inner, @"<time[^>]+datetime=""([^""]+)""", RegexOptions.IgnoreCase);
                    if (timeMatch.Success) chDate = timeMatch.Groups[1].Value;
                    chapters.Add(new Dictionary<string, object>
                    {
                        { "id", chId },
                        { "title", string.IsNullOrEmpty(chTitle) ? "Chapter" : chTitle },
                        { "date", chDate }
                    });
                }
                chapterSourceAvailable = true;
            }
            catch { chapters.Clear(); }
        }

        var coverImage = AsDictionary(media.ContainsKey("coverImage") ? media["coverImage"] : null);
        var startDate = AsDictionary(media.ContainsKey("startDate") ? media["startDate"] : null);
        string country = StringValue(media, "countryOfOrigin");
        string mediaStatus = StringValue(media, "status");
        var genres = ToStringList(media.ContainsKey("genres") ? media["genres"] : null);
        var staff = AsDictionary(media.ContainsKey("staff") ? media["staff"] : null);
        var staffEdges = AsDictionaryList(staff.ContainsKey("edges") ? staff["edges"] : null);
        var authors = new List<string>();
        foreach (var edge in staffEdges)
        {
            var node = AsDictionary(edge.ContainsKey("node") ? edge["node"] : null);
            if (StringValue(edge, "role").IndexOf("Story", StringComparison.OrdinalIgnoreCase) >= 0 || StringValue(edge, "role").IndexOf("Art", StringComparison.OrdinalIgnoreCase) >= 0)
            {
                string author = StringValue(AsDictionary(node.ContainsKey("name") ? node["name"] : null), "full");
                if (!string.IsNullOrWhiteSpace(author) && !authors.Contains(author)) authors.Add(author);
            }
        }

        var result = new Dictionary<string, object>
        {
            { "id", id },
            { "slug", wcId },
            { "weebcentralId", wcId },
            { "weebcentralSlug", wcSlug },
            { "title", title },
            { "cover", FirstNonEmpty(StringValue(coverImage, "extraLarge"), StringValue(coverImage, "large"), StringValue(coverImage, "medium")) },
            { "description", CleanText(StringValue(media, "description")) },
            { "authors", authors },
            { "tags", genres },
            { "status", AniListStatusLabel(mediaStatus) },
            { "type", country == "KR" ? "Manhwa" : country == "CN" ? "Manhua" : country == "JP" ? "Manga" : "" },
            { "released", StringValue(startDate, "year") },
            { "aniListChapters", media.ContainsKey("chapters") ? media["chapters"] : null },
            { "averageScore", media.ContainsKey("averageScore") ? media["averageScore"] : null },
            { "anilistUrl", StringValue(media, "siteUrl") },
            { "chapterSourceAvailable", chapterSourceAvailable },
            { "chapters", chapters }
        };
        WriteJson(res, 200, result);
    }

    private async Task<Dictionary<string, object>> GetAniListPageAsync(int page, int perPage, string search, string genre, string status, string country, string[] sort)
    {
        string normalizedSearch = string.IsNullOrWhiteSpace(search) ? "" : search.Trim();
        string normalizedGenre = string.IsNullOrWhiteSpace(genre) ? "" : genre.Trim();
        string normalizedStatus = string.IsNullOrWhiteSpace(status) ? "" : status.Trim();
        string normalizedCountry = string.IsNullOrWhiteSpace(country) ? "" : country.Trim();
        string cacheKey = "page|" + page + "|" + perPage + "|" + normalizedSearch + "|" + normalizedGenre + "|" + normalizedStatus + "|" + normalizedCountry + "|" + string.Join(",", sort ?? new string[0]);
        var cached = ReadAniListCache(cacheKey) as Dictionary<string, object>;
        if (cached != null) return cached;

        // Omit unset optional variables from the query and payload; AniList treats explicit null filters (e.g. countryOfOrigin: null) as empty-matching filters.
        var varDefs = new List<string> { "$page:Int", "$perPage:Int", "$sort:[MediaSort]" };
        var mediaArgs = new List<string> { "type:MANGA", "sort:$sort", "isAdult:false" };
        var variables = new Dictionary<string, object>
        {
            { "page", page },
            { "perPage", perPage },
            { "sort", sort }
        };

        if (!string.IsNullOrEmpty(normalizedSearch))
        {
            varDefs.Add("$search:String");
            mediaArgs.Add("search:$search");
            variables["search"] = normalizedSearch;
        }
        if (!string.IsNullOrEmpty(normalizedGenre))
        {
            string canonicalGenre;
            if (aniListGenres.TryGetValue(normalizedGenre, out canonicalGenre))
            {
                varDefs.Add("$genreIn:[String]");
                mediaArgs.Add("genre_in:$genreIn");
                variables["genreIn"] = new[] { canonicalGenre };
            }
            else if (string.Equals(normalizedGenre, "Manhwa", StringComparison.OrdinalIgnoreCase))
            {
                if (string.IsNullOrEmpty(normalizedCountry)) normalizedCountry = "KR";
            }
            else if (string.Equals(normalizedGenre, "Manhua", StringComparison.OrdinalIgnoreCase))
            {
                if (string.IsNullOrEmpty(normalizedCountry)) normalizedCountry = "CN";
            }
            else
            {
                string tagName = string.Equals(normalizedGenre, "School Life", StringComparison.OrdinalIgnoreCase) ? "School" : normalizedGenre;
                varDefs.Add("$tagIn:[String]");
                mediaArgs.Add("tag_in:$tagIn");
                variables["tagIn"] = new[] { tagName };
            }
        }
        if (!string.IsNullOrEmpty(normalizedStatus))
        {
            varDefs.Add("$status:MediaStatus");
            mediaArgs.Add("status:$status");
            variables["status"] = normalizedStatus;
        }
        if (!string.IsNullOrEmpty(normalizedCountry))
        {
            varDefs.Add("$countryOfOrigin:CountryCode");
            mediaArgs.Add("countryOfOrigin:$countryOfOrigin");
            variables["countryOfOrigin"] = normalizedCountry;
        }

        string query = "query(" + string.Join(",", varDefs) + ") {\n"
            + "          Page(page:$page,perPage:$perPage) {\n"
            + "            pageInfo { hasNextPage total }\n"
            + "            media(" + string.Join(",", mediaArgs) + ") {\n"
            + "              id title { english romaji native } coverImage { extraLarge large medium }\n"
            + "              description(asHtml:false) genres status countryOfOrigin format chapters averageScore popularity trending\n"
            + "              startDate { year } siteUrl\n"
            + "            }\n"
            + "          }\n"
            + "        }";
        var root = AsDictionary(await PostAniListAsync(query, variables));
        var data = AsDictionary(root.ContainsKey("data") ? root["data"] : null);
        var pageData = AsDictionary(data.ContainsKey("Page") ? data["Page"] : null);
        var pageInfo = AsDictionary(pageData.ContainsKey("pageInfo") ? pageData["pageInfo"] : null);
        var mediaList = AsObjectList(pageData.ContainsKey("media") ? pageData["media"] : null);
        var items = new List<Dictionary<string, object>>();
        foreach (object mediaItem in mediaList)
        {
            var media = AsDictionary(mediaItem);
            var title = AsDictionary(media.ContainsKey("title") ? media["title"] : null);
            var cover = AsDictionary(media.ContainsKey("coverImage") ? media["coverImage"] : null);
            var startDate = AsDictionary(media.ContainsKey("startDate") ? media["startDate"] : null);
            string countryOfOrigin = StringValue(media, "countryOfOrigin");
            string mediaStatus = StringValue(media, "status");
            items.Add(new Dictionary<string, object>
            {
                { "id", StringValue(media, "id") },
                { "slug", "series" },
                { "title", FirstNonEmpty(StringValue(title, "english"), StringValue(title, "romaji"), StringValue(title, "native")) },
                { "titleEnglish", StringValue(title, "english") },
                { "titleRomaji", StringValue(title, "romaji") },
                { "titleNative", StringValue(title, "native") },
                { "cover", FirstNonEmpty(StringValue(cover, "extraLarge"), StringValue(cover, "large"), StringValue(cover, "medium")) },
                { "description", CleanText(StringValue(media, "description")) },
                { "tags", ToStringList(media.ContainsKey("genres") ? media["genres"] : null) },
                { "status", AniListStatusLabel(mediaStatus) },
                { "type", countryOfOrigin == "KR" ? "Manhwa" : countryOfOrigin == "CN" ? "Manhua" : countryOfOrigin == "JP" ? "Manga" : "" },
                { "released", StringValue(startDate, "year") },
                { "chapters", media.ContainsKey("chapters") ? media["chapters"] : null },
                { "averageScore", media.ContainsKey("averageScore") ? media["averageScore"] : null },
                { "popularity", media.ContainsKey("popularity") ? media["popularity"] : null },
                { "trending", media.ContainsKey("trending") ? media["trending"] : null },
                { "anilistUrl", StringValue(media, "siteUrl") }
            });
        }
        var result = new Dictionary<string, object>
        {
            { "items", items },
            { "hasNextPage", pageInfo.ContainsKey("hasNextPage") && Convert.ToBoolean(pageInfo["hasNextPage"]) },
            { "total", pageInfo.ContainsKey("total") ? pageInfo["total"] : 0 }
        };
        WriteAniListCache(cacheKey, result, TimeSpan.FromMinutes(2));
        return result;
    }

    private async Task<Dictionary<string, object>> GetAniListMediaAsync(string id)
    {
        string cacheKey = "media|" + id;
        var cached = ReadAniListCache(cacheKey) as Dictionary<string, object>;
        if (cached != null) return cached;
        const string query = @"query($id:Int) {
          Media(id:$id,type:MANGA) {
            id title { english romaji native } coverImage { extraLarge large medium }
            description(asHtml:false) genres status countryOfOrigin format chapters averageScore popularity trending
            startDate { year } siteUrl staff(perPage:10) { edges { role node { name { full } } } }
          }
        }";
        int numericId;
        if (!int.TryParse(id, out numericId)) return null;
        var root = AsDictionary(await PostAniListAsync(query, new Dictionary<string, object> { { "id", numericId } }));
        var data = AsDictionary(root.ContainsKey("data") ? root["data"] : null);
        if (!data.ContainsKey("Media") || data["Media"] == null) return null;
        var media = AsDictionary(data["Media"]);
        if (media.Count > 0) WriteAniListCache(cacheKey, media, TimeSpan.FromHours(1));
        return media;
    }

    private static JavaScriptSerializer CreateJsonSerializer()
    {
        return new JavaScriptSerializer { MaxJsonLength = int.MaxValue };
    }

    private async Task<object> PostAniListAsync(string query, Dictionary<string, object> variables)
    {
        var serializer = CreateJsonSerializer();
        var payload = new Dictionary<string, object> { { "query", query }, { "variables", variables } };
        using (var content = new StringContent(serializer.Serialize(payload), Encoding.UTF8, "application/json"))
        using (var response = await aniListHttp.PostAsync("https://graphql.anilist.co", content))
        {
            string body = await response.Content.ReadAsStringAsync();
            if (!response.IsSuccessStatusCode)
                throw new Exception((int)response.StatusCode == 429
                    ? "AniList is rate limiting requests right now. Please try again in a minute."
                    : "AniList returned HTTP " + (int)response.StatusCode + ". Please try again shortly.");
            object parsed = serializer.DeserializeObject(body);
            var root = AsDictionary(parsed);
            if (root.ContainsKey("errors"))
            {
                var errors = AsObjectList(root["errors"]);
                string message = errors.Count > 0 ? StringValue(AsDictionary(errors[0]), "message") : "AniList request failed.";
                throw new Exception(string.IsNullOrWhiteSpace(message) ? "AniList request failed." : message);
            }
            return parsed;
        }
    }

    private async Task<Dictionary<string, object>> FindWeebCentralSeriesAsync(List<string> titleAliases)
    {
        Dictionary<string, object> best = null;
        double bestScore = 0;
        foreach (string alias in titleAliases)
        {
            var content = new FormUrlEncodedContent(new[] { new KeyValuePair<string, string>("text", alias) });
            using (var response = await http.PostAsync("https://weebcentral.com/search/simple?location=main", content))
            {
                string html = await response.Content.ReadAsStringAsync();
                var candidates = ParseWeebCentralQuickSearch(html);
                foreach (var candidate in candidates)
                {
                    double score = TitleMatchScore(alias, StringValue(candidate, "title"));
                    if (score > bestScore)
                    {
                        bestScore = score;
                        best = candidate;
                    }
                }
            }
            if (bestScore >= 0.98) break;
        }
        return bestScore >= 0.65 ? best : null;
    }

    private static List<Dictionary<string, object>> ParseWeebCentralQuickSearch(string html)
    {
        var items = new List<Dictionary<string, object>>();
        var seen = new HashSet<string>();
        var matches = Regex.Matches(html, @"<a\s+href=""(?:https://weebcentral\.com)?/series/([^/""]+)/([^""?#]+)""[^>]*>([\s\S]*?)</a>", RegexOptions.IgnoreCase);
        foreach (Match match in matches)
        {
            string id = match.Groups[1].Value;
            if (!seen.Add(id)) continue;
            string inner = match.Groups[3].Value;
            string title = CleanText(inner);
            if (string.IsNullOrWhiteSpace(title))
            {
                var alt = Regex.Match(inner, @"<img[^>]+alt=""([^""]+)""", RegexOptions.IgnoreCase);
                if (alt.Success) title = HttpUtility.HtmlDecode(alt.Groups[1].Value);
            }
            items.Add(new Dictionary<string, object>
            {
                { "id", id },
                { "slug", match.Groups[2].Value },
                { "title", title }
            });
        }
        return items;
    }

    private static double TitleMatchScore(string first, string second)
    {
        string a = NormalizeTitle(first);
        string b = NormalizeTitle(second);
        if (a.Length == 0 || b.Length == 0) return 0;
        if (a == b) return 1;
        if (a.Contains(b) || b.Contains(a)) return 0.82;
        var aWords = new HashSet<string>(a.Split(new[] { ' ' }, StringSplitOptions.RemoveEmptyEntries));
        var bWords = new HashSet<string>(b.Split(new[] { ' ' }, StringSplitOptions.RemoveEmptyEntries));
        int common = 0;
        foreach (string word in aWords) if (bWords.Contains(word)) common++;
        return (double)common / Math.Max(aWords.Count, bWords.Count);
    }

    private static string NormalizeTitle(string value)
    {
        return Regex.Replace((value ?? "").ToLowerInvariant(), @"[^\p{L}\p{Nd}]+", " ").Trim();
    }

    private static int ParseInt(string value, int fallback)
    {
        int result;
        return int.TryParse(value, out result) ? result : fallback;
    }

    private static string AniListStatusLabel(string status)
    {
        if (status == "RELEASING") return "Ongoing";
        if (status == "FINISHED") return "Complete";
        if (status == "HIATUS") return "Hiatus";
        if (status == "CANCELLED") return "Cancelled";
        if (status == "NOT_YET_RELEASED") return "Not yet released";
        return status ?? "";
    }

    private static Dictionary<string, object> AsDictionary(object value)
    {
        return value as Dictionary<string, object> ?? new Dictionary<string, object>();
    }

    private static List<object> AsObjectList(object value)
    {
        var array = value as object[];
        if (array != null) return new List<object>(array);
        var list = value as List<object>;
        return list ?? new List<object>();
    }

    private static List<Dictionary<string, object>> AsDictionaryList(object value)
    {
        var result = new List<Dictionary<string, object>>();
        foreach (object item in AsObjectList(value)) result.Add(AsDictionary(item));
        return result;
    }

    private static string StringValue(Dictionary<string, object> dictionary, string key)
    {
        if (dictionary == null || !dictionary.ContainsKey(key) || dictionary[key] == null) return "";
        return Convert.ToString(dictionary[key], System.Globalization.CultureInfo.InvariantCulture) ?? "";
    }

    private static string FirstNonEmpty(params string[] values)
    {
        foreach (string value in values) if (!string.IsNullOrWhiteSpace(value)) return value;
        return "";
    }

    private static List<string> ToStringList(object value)
    {
        var result = new List<string>();
        foreach (object item in AsObjectList(value))
        {
            string text = Convert.ToString(item, System.Globalization.CultureInfo.InvariantCulture);
            if (!string.IsNullOrWhiteSpace(text)) result.Add(text);
        }
        return result;
    }

    private static object ReadAniListCache(string key)
    {
        lock (cacheLock)
        {
            CachedValue entry;
            if (!aniListCache.TryGetValue(key, out entry)) return null;
            if (entry.ExpiresAt <= DateTime.UtcNow)
            {
                aniListCache.Remove(key);
                return null;
            }
            return entry.Value;
        }
    }

    private static void WriteAniListCache(string key, object value, TimeSpan lifetime)
    {
        lock (cacheLock)
        {
            if (aniListCache.Count >= 250)
            {
                var expired = new List<string>();
                var now = DateTime.UtcNow;
                foreach (var kv in aniListCache) if (kv.Value.ExpiresAt <= now) expired.Add(kv.Key);
                foreach (var k in expired) aniListCache.Remove(k);
                if (aniListCache.Count >= 250) aniListCache.Clear();
            }
            aniListCache[key] = new CachedValue { ExpiresAt = DateTime.UtcNow.Add(lifetime), Value = value };
        }
    }

    private async Task HandleChapterAsync(HttpListenerRequest req, HttpListenerResponse res)
    {
        string id = req.QueryString["id"] ?? "";
        if (string.IsNullOrWhiteSpace(id))
        {
            WriteJson(res, 400, new Dictionary<string, object> { { "error", "Missing chapter id" } });
            return;
        }
        string url = "https://weebcentral.com/chapters/" + Uri.EscapeDataString(id) + "/images?is_prev=False&current_page=1&reading_style=long_strip";
        string html = await http.GetStringAsync(url);

        var images = new List<string>();
        var imgMatches = Regex.Matches(html, @"<img[\s\S]*?src=""([^""]+)""", RegexOptions.IgnoreCase);
        foreach (Match m in imgMatches)
        {
            string src = m.Groups[1].Value;
            if (src.StartsWith("http://") || src.StartsWith("https://"))
            {
                images.Add(src);
            }
        }
        WriteJson(res, 200, new Dictionary<string, object>
        {
            { "chapterId", id },
            { "images", images }
        });
    }

    private static readonly string[] AllowedImageHostSuffixes = new[]
    {
        "weebcentral.com",
        "compsci88.com",
        "planeptune.us",
        "lowee.us",
        "leanbox.us",
        "lastation.us",
        "s4.anilist.co",
        "anilist.co"
    };

    private static bool IsAllowedImageHost(Uri uri)
    {
        if (uri == null || (uri.Scheme != Uri.UriSchemeHttp && uri.Scheme != Uri.UriSchemeHttps)) return false;
        if (uri.IsLoopback) return false;
        string host = (uri.Host ?? "").ToLowerInvariant();
        if (string.IsNullOrEmpty(host) || host == "localhost" || host.EndsWith(".local") || host.EndsWith(".internal")) return false;
        IPAddress ip;
        if (IPAddress.TryParse(host, out ip)) return false;
        foreach (string suffix in AllowedImageHostSuffixes)
        {
            if (host == suffix || host.EndsWith("." + suffix)) return true;
        }
        return false;
    }

    private async Task HandleImageProxyAsync(HttpListenerRequest req, HttpListenerResponse res)
    {
        string targetUrl = req.QueryString["url"] ?? "";
        Uri uri;
        if (!Uri.TryCreate(targetUrl, UriKind.Absolute, out uri) || (uri.Scheme != Uri.UriSchemeHttp && uri.Scheme != Uri.UriSchemeHttps))
        {
            res.StatusCode = 400;
            res.Close();
            return;
        }
        if (!IsAllowedImageHost(uri))
        {
            res.StatusCode = 403;
            res.Close();
            return;
        }

        const long maxBytes = 15L * 1024L * 1024L;
        using (var requestMsg = new HttpRequestMessage(HttpMethod.Get, uri))
        {
            requestMsg.Headers.TryAddWithoutValidation("Referer", "https://weebcentral.com/");
            using (var resp = await http.SendAsync(requestMsg, HttpCompletionOption.ResponseHeadersRead))
            {
                if (!IsAllowedImageHost(resp.RequestMessage.RequestUri))
                {
                    res.StatusCode = 403;
                    res.Close();
                    return;
                }
                string contentType = resp.Content.Headers.ContentType != null ? resp.Content.Headers.ContentType.MediaType.ToLowerInvariant() : "";
                if (!contentType.StartsWith("image/") || contentType.Contains("svg"))
                {
                    res.StatusCode = 415;
                    res.Close();
                    return;
                }
                if (resp.Content.Headers.ContentLength.HasValue && resp.Content.Headers.ContentLength.Value > maxBytes)
                {
                    res.StatusCode = 413;
                    res.Close();
                    return;
                }
                res.StatusCode = (int)resp.StatusCode;
                res.ContentType = resp.Content.Headers.ContentType.ToString();
                res.Headers.Add("Cache-Control", "public, max-age=86400");
                var bytes = await resp.Content.ReadAsByteArrayAsync();
                if (bytes.Length > maxBytes)
                {
                    res.StatusCode = 413;
                    res.Close();
                    return;
                }
                res.ContentLength64 = bytes.Length;
                await res.OutputStream.WriteAsync(bytes, 0, bytes.Length);
                res.Close();
            }
        }
    }

    private static string ExtractChapterTitle(string inner)
    {
        var spanMatches = Regex.Matches(inner ?? "", @"<span([^>]*)>([^<]+)</span>", RegexOptions.IgnoreCase);
        foreach (Match m in spanMatches)
        {
            string attrs = m.Groups[1].Value;
            if (attrs.IndexOf("last_read_chapter", StringComparison.OrdinalIgnoreCase) >= 0) continue;
            string text = CleanText(m.Groups[2].Value);
            if (string.IsNullOrEmpty(text) || string.Equals(text, "Last Read", StringComparison.OrdinalIgnoreCase)) continue;
            return text;
        }
        string withoutTime = Regex.Replace(inner ?? "", @"<time[\s\S]*?</time>", " ", RegexOptions.IgnoreCase);
        return CleanText(withoutTime);
    }

    private static string CleanText(string raw)
    {
        string noTags = Regex.Replace(raw, @"<[^>]+>", " ");
        return HttpUtility.HtmlDecode(Regex.Replace(noTags, @"\s+", " ").Trim());
    }

    private static void WriteJson(HttpListenerResponse res, int statusCode, object payload)
    {
        res.StatusCode = statusCode;
        res.ContentType = "application/json; charset=utf-8";
        byte[] bytes = Encoding.UTF8.GetBytes(CreateJsonSerializer().Serialize(payload));
        res.ContentLength64 = bytes.Length;
        res.OutputStream.Write(bytes, 0, bytes.Length);
        res.Close();
    }
}
'@

Add-Type -TypeDefinition $csharpCode -ReferencedAssemblies @("System.Net.Http", "System.Web", "System.Web.Extensions")
$server = New-Object MangaCosmicServer($PublicDir, $Port)
$server.Start()
