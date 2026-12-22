using System;
using System.Collections.Generic;
using System.Text.Json;
namespace System.Web.Script.Serialization
{
    public class JavaScriptSerializer
    {
        public int MaxJsonLength { get; set; }
        public object DeserializeObject(string json)
        {
            using (JsonDocument d = JsonDocument.Parse(json)) return Conv(d.RootElement);
        }
        static object Conv(JsonElement e)
        {
            switch (e.ValueKind)
            {
                case JsonValueKind.Object:
                    Dictionary<string, object> r = new Dictionary<string, object>();
                    foreach (JsonProperty p in e.EnumerateObject()) r[p.Name] = Conv(p.Value);
                    return r;
                case JsonValueKind.Array:
                    List<object> l = new List<object>();
                    foreach (JsonElement x in e.EnumerateArray()) l.Add(Conv(x));
                    return l.ToArray();
                case JsonValueKind.String: return e.GetString();
                case JsonValueKind.Number: { long v; if (e.TryGetInt64(out v)) return (int)Math.Min(v, int.MaxValue) == v ? (object)(int)v : (object)v; return e.GetDouble(); }
                case JsonValueKind.True: return true;
                case JsonValueKind.False: return false;
                default: return null;
            }
        }
    }
}
