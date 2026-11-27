using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Net;
using System.Net.Cache;
using System.Net.Http;
using System.Net.Security;
using System.Net.Sockets;
using System.Security.Authentication;
using System.Security.Cryptography;
using System.Security.Cryptography.X509Certificates;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using AiDevOffline;

public sealed class AtelierCertificateTrustResult {
    public bool Success { get; private set; }
    public string Code { get; private set; }
    public AtelierCertificateTrust.ConnectionValidator Validator { get; private set; }
    public bool Prepared { get { return Validator != null; } }

    internal AtelierCertificateTrustResult(string code, bool success = false, AtelierCertificateTrust.ConnectionValidator validator = null) {
        Code = "atelier-certificate-" + code;
        Success = success;
        Validator = validator;
    }
}

public static class AtelierCertificateTrust {
    const int MaxCertificateBytes = 262144;
    const X509ChainStatusFlags MissingTrust = X509ChainStatusFlags.UntrustedRoot | X509ChainStatusFlags.PartialChain;

    sealed class Deadline {
        readonly Stopwatch clock = Stopwatch.StartNew();
        readonly int milliseconds;

        public Deadline(int seconds) {
            milliseconds = Math.Max(1, Math.Min(seconds, 60)) * 1000;
        }

        public int Remaining() {
            int left = milliseconds - (int)clock.ElapsedMilliseconds;
            if (left <= 0) throw new TimeoutException();
            return left;
        }

        public void Wait(Task operation) {
            try {
                if (!operation.Wait(Remaining())) throw new TimeoutException();
            } catch (AggregateException error) {
                throw error.GetBaseException();
            }
        }
    }

    sealed class PeerProbe {
        public byte[] Leaf;
        public readonly List<byte[]> Chain = new List<byte[]>();
        public bool Trusted;
        public string Failure = "probe-failed";

        public bool Validate(object sender, X509Certificate certificate, X509Chain chain, SslPolicyErrors errors) {
            if (certificate == null) return false;
            Leaf = certificate.GetRawCertData();
            if (errors == SslPolicyErrors.None) return true;
            if ((errors & SslPolicyErrors.RemoteCertificateNameMismatch) != 0) {
                Failure = "name-mismatch";
                return false;
            }
            using (var leaf = new X509Certificate2(Leaf)) {
                DateTime now = DateTime.Now;
                if (now > leaf.NotAfter) { Failure = "expired"; return false; }
                if (now < leaf.NotBefore) { Failure = "not-yet-valid"; return false; }
            }
            if (errors != SslPolicyErrors.RemoteCertificateChainErrors || chain == null) return false;
            var status = X509ChainStatusFlags.NoError;
            foreach (X509ChainStatus item in chain.ChainStatus) status |= item.Status;
            if ((status & ~MissingTrust) == X509ChainStatusFlags.NoError && status != X509ChainStatusFlags.NoError) {
                Failure = "untrusted";
                foreach (X509ChainElement element in chain.ChainElements) Chain.Add(element.Certificate.RawData);
            } else {
                Failure = "chain-invalid";
            }
            return false;
        }
    }

    public sealed class ConnectionValidator {
        readonly Uri target;
        readonly byte[] candidate;
        readonly int timeoutSeconds;

        internal ConnectionValidator(Uri target, byte[] candidate, int timeoutSeconds) {
            this.target = target;
            this.candidate = candidate;
            this.timeoutSeconds = timeoutSeconds;
        }

        public WebRequestHandler CreateHandler() {
            return new WebRequestHandler { AllowAutoRedirect = false, ServerCertificateValidationCallback = ValidateRequest };
        }

        bool ValidateRequest(object sender, X509Certificate certificate, X509Chain chain, SslPolicyErrors errors) {
            var request = sender as HttpWebRequest;
            if (request == null || request.RequestUri.Scheme != target.Scheme || request.RequestUri.Port != target.Port ||
                !String.Equals(request.RequestUri.IdnHost, target.IdnHost, StringComparison.OrdinalIgnoreCase)) return false;
            var probe = new PeerProbe();
            try {
                return probe.Validate(sender, certificate, chain, errors) ||
                    (probe.Failure == "untrusted" && CanAnchorBeforeDeadline(probe, candidate, new Deadline(timeoutSeconds)));
            } catch (Exception) {
                return false;
            }
        }
    }

    static string FailureFrom(Exception error) {
        if (error is TimeoutException) return "timeout";
        var socket = error as SocketException;
        if (socket != null) {
            if (socket.SocketErrorCode == SocketError.HostNotFound || socket.SocketErrorCode == SocketError.NoData ||
                socket.SocketErrorCode == SocketError.TryAgain) return "dns-failed";
            if (socket.SocketErrorCode == SocketError.TimedOut) return "timeout";
            return "connection-failed";
        }
        return error.InnerException == null ? "probe-failed" : FailureFrom(error.InnerException);
    }

    static PeerProbe Probe(Uri target, Deadline deadline, byte[] candidate = null) {
        var probe = new PeerProbe();
        try {
            using (var tcp = new TcpClient(Socket.OSSupportsIPv6 ? AddressFamily.InterNetworkV6 : AddressFamily.InterNetwork)) {
                if (tcp.Client.AddressFamily == AddressFamily.InterNetworkV6) tcp.Client.DualMode = true;
                deadline.Wait(tcp.ConnectAsync(target.IdnHost, target.Port));
                using (var tls = new SslStream(tcp.GetStream(), false, (sender, certificate, chain, errors) => {
                    if (probe.Validate(sender, certificate, chain, errors)) return true;
                    if (candidate == null || probe.Failure != "untrusted") return false;
                    try {
                        if (CanAnchorBeforeDeadline(probe, candidate, deadline)) {
                            probe.Failure = "probe-failed";
                            return true;
                        }
                        probe.Failure = "source-not-issuer";
                    } catch (TimeoutException) { probe.Failure = "timeout"; }
                    return false;
                })) {
                    // Use the same protocol policy as Windows PowerShell's HttpClient and send no HTTP data.
                    deadline.Wait(tls.AuthenticateAsClientAsync(target.IdnHost, null,
                        (SslProtocols)ServicePointManager.SecurityProtocol, false));
                    probe.Trusted = true;
                }
            }
        } catch (Exception error) {
            if (error is TimeoutException || probe.Failure == "probe-failed") probe.Failure = FailureFrom(error);
        }
        return probe;
    }

    static byte[] DownloadCertificate(Uri uri, Deadline deadline) {
        var request = (HttpWebRequest)WebRequest.Create(uri);
        request.Proxy = null;
        request.AllowAutoRedirect = false;
        request.Credentials = null;
        request.UseDefaultCredentials = false;
        request.KeepAlive = false;
        request.CachePolicy = new RequestCachePolicy(RequestCacheLevel.NoCacheNoStore);
        try {
            deadline.Remaining();
            Task<WebResponse> pending = request.GetResponseAsync();
            deadline.Wait(pending);
            using (var response = (HttpWebResponse)pending.Result) {
                if (response.StatusCode != HttpStatusCode.OK) throw new InvalidOperationException();
                if (response.ContentLength > MaxCertificateBytes) throw new InvalidDataException();
                using (var stream = response.GetResponseStream())
                using (var contents = new MemoryStream()) {
                    var buffer = new byte[4096];
                    while (true) {
                        deadline.Remaining();
                        Task<int> read = stream.ReadAsync(buffer, 0, buffer.Length);
                        deadline.Wait(read);
                        int count = read.Result;
                        if (count == 0) return contents.ToArray();
                        if (contents.Length + count > MaxCertificateBytes) throw new InvalidDataException();
                        contents.Write(buffer, 0, count);
                    }
                }
            }
        } catch (WebException error) {
            if (error.Response != null) error.Response.Dispose();
            throw;
        } finally {
            request.Abort();
        }
    }

    static string DeploymentFingerprintName(Uri target) {
        string host = target.IdnHost.TrimEnd('.').ToLowerInvariant();
        IPAddress address;
        if (IPAddress.TryParse(host, out address)) {
            if (address.AddressFamily == AddressFamily.InterNetworkV6 && address.ScopeId != 0) throw new InvalidDataException();
            host = address.ToString().Replace(':', '_');
        } else if (!Regex.IsMatch(host, @"\A[a-z0-9](?:[a-z0-9.\-]*[a-z0-9])?\z") ||
            Regex.IsMatch(host, @"\A(?:con|prn|aux|nul|com[1-9]|lpt[1-9])\.")) {
            throw new InvalidDataException();
        }
        return host + "-" + target.Port.ToString(CultureInfo.InvariantCulture) + ".sha256";
    }

    public static string DeploymentFingerprintName(string atelierUrl) {
        Uri target;
        if (!Uri.TryCreate(atelierUrl, UriKind.Absolute, out target) || target.Scheme != Uri.UriSchemeHttps ||
            !String.IsNullOrEmpty(target.UserInfo) || !String.IsNullOrEmpty(target.Query) || !String.IsNullOrEmpty(target.Fragment))
            throw new ArgumentException("atelier-certificate-target-invalid");
        return DeploymentFingerprintName(target);
    }

    static void VerifyDirectory(string directory) {
        const FileAttributes mask = FileAttributes.Directory | FileAttributes.ReparsePoint;
        if ((File.GetAttributes(directory) & mask) != FileAttributes.Directory) throw new InvalidDataException();
    }

    static void VerifyCertificateFile(string path) {
        if ((File.GetAttributes(path) & (FileAttributes.Directory | FileAttributes.ReparsePoint | FileAttributes.Device)) != 0)
            throw new InvalidDataException();
    }

    static byte[] ReadCertificateFile(string path, int maximumBytes) {
        VerifyCertificateFile(path);
        using (var source = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.Read)) {
            VerifyCertificateFile(path);
            long length = source.Length;
            if (length < 1 || length > maximumBytes) throw new InvalidDataException();
            using (var reader = new BinaryReader(source)) {
                byte[] bytes = reader.ReadBytes((int)length);
                if (bytes.Length != length) throw new InvalidDataException();
                return bytes;
            }
        }
    }

    static string ReadDeploymentFingerprint(Uri target, string deploymentDirectory, Deadline deadline) {
        string directory = Path.GetFullPath(Path.Combine(deploymentDirectory, "certificates"));
        string path = Path.Combine(directory, DeploymentFingerprintName(target));
        deadline.Remaining();
        byte[] bytes;
        try {
            VerifyDirectory(directory);
            bytes = ReadCertificateFile(path, 66);
        } catch (FileNotFoundException) { return null; }
        catch (DirectoryNotFoundException) { return null; }
        VerifyDirectory(directory);
        string value = Encoding.ASCII.GetString(bytes);
        if (!Regex.IsMatch(value, @"\A[0-9a-fA-F]{64}(?:\r?\n)?\z")) throw new InvalidDataException();
        return value.Substring(0, 64);
    }

    public static string PublicCertificateFingerprint(string path) {
        using (var certificate = HospitalCertificate.ReadPublicCertificateBytes(ReadCertificateFile(path, MaxCertificateBytes))) {
            DateTime now = DateTime.Now;
            if (now > certificate.NotAfter) throw new InvalidDataException("atelier-certificate-expired");
            if (now < certificate.NotBefore) throw new InvalidDataException("atelier-certificate-not-yet-valid");
            return HospitalCertificate.Fingerprint(certificate);
        }
    }

    static bool CanAnchor(PeerProbe probe, byte[] candidateBytes, int timeoutMilliseconds) {
        var intermediates = new X509Certificate2Collection();
        try {
            foreach (byte[] bytes in probe.Chain) intermediates.Add(new X509Certificate2(bytes));
            using (var leaf = new X509Certificate2(probe.Leaf))
            using (var candidate = new X509Certificate2(candidateBytes))
            using (var chain = new X509Chain()) {
                chain.ChainPolicy.RevocationMode = X509RevocationMode.NoCheck;
                chain.ChainPolicy.VerificationFlags = X509VerificationFlags.AllowUnknownCertificateAuthority;
                chain.ChainPolicy.ApplicationPolicy.Add(new Oid("1.3.6.1.5.5.7.3.1"));
                chain.ChainPolicy.UrlRetrievalTimeout = TimeSpan.FromMilliseconds(timeoutMilliseconds);
                chain.ChainPolicy.ExtraStore.AddRange(intermediates);
                chain.ChainPolicy.ExtraStore.Add(candidate);
                return chain.Build(leaf) && chain.ChainElements.Count != 0 &&
                    HospitalCertificate.Fingerprint(chain.ChainElements[chain.ChainElements.Count - 1].Certificate) ==
                    HospitalCertificate.Fingerprint(candidate);
            }
        } finally {
            foreach (X509Certificate2 certificate in intermediates) certificate.Dispose();
        }
    }

    static bool CanAnchorBeforeDeadline(PeerProbe probe, byte[] candidate, Deadline deadline) {
        int remaining = deadline.Remaining();
        // Windows may retrieve a missing issuer. Bound the caller's wait even if that lookup outlives it.
        Task<bool> validation = Task.Run(() => CanAnchor(probe, candidate, remaining));
        deadline.Wait(validation);
        return validation.Result;
    }

    public static AtelierCertificateTrustResult Ensure(string atelierUrl, string certificateUrl, string certificateSha256, int timeoutSeconds) {
        return Ensure(atelierUrl, certificateUrl, certificateSha256, timeoutSeconds, null);
    }

    public static AtelierCertificateTrustResult Ensure(string atelierUrl, string certificateUrl, string certificateSha256, int timeoutSeconds,
        string deploymentDirectory) {
        Uri target;
        if (!Uri.TryCreate(atelierUrl, UriKind.Absolute, out target) || !String.IsNullOrEmpty(target.UserInfo) ||
            (target.Scheme != Uri.UriSchemeHttp && target.Scheme != Uri.UriSchemeHttps))
            return new AtelierCertificateTrustResult("target-invalid");
        if (target.Scheme == Uri.UriSchemeHttp) return new AtelierCertificateTrustResult("not-applicable", true);

        var deadline = new Deadline(timeoutSeconds);
        PeerProbe probe = Probe(target, deadline);
        if (probe.Trusted) return new AtelierCertificateTrustResult("trusted", true);
        if (probe.Failure != "untrusted") return new AtelierCertificateTrustResult(probe.Failure);

        string pin = (certificateSha256 ?? "").Trim();
        if (pin.Length > 0 && !Regex.IsMatch(pin, @"\A[0-9a-fA-F]{64}\z"))
            return new AtelierCertificateTrustResult("pin-invalid");
        byte[] bytes = probe.Leaf;
        if (!String.IsNullOrWhiteSpace(certificateUrl)) {
            Uri source;
            if (!Uri.TryCreate(certificateUrl, UriKind.Absolute, out source) || source.Scheme != Uri.UriSchemeHttps ||
                !String.IsNullOrEmpty(source.UserInfo) || !String.IsNullOrEmpty(source.Fragment))
                return new AtelierCertificateTrustResult("source-invalid");
            try { bytes = DownloadCertificate(source, deadline); }
            catch (InvalidDataException) { return new AtelierCertificateTrustResult("source-invalid"); }
            catch (Exception) { return new AtelierCertificateTrustResult("source-unreachable"); }
        } else if (pin.Length == 0) {
            if (String.IsNullOrWhiteSpace(deploymentDirectory)) return new AtelierCertificateTrustResult("untrusted");
            try { pin = ReadDeploymentFingerprint(target, deploymentDirectory, deadline); }
            catch (TimeoutException) { return new AtelierCertificateTrustResult("timeout"); }
            catch (Exception) { return new AtelierCertificateTrustResult("deployment-source-invalid"); }
            if (pin == null) return new AtelierCertificateTrustResult("untrusted");
        }

        try {
            using (var candidate = HospitalCertificate.ReadPublicCertificateBytes(bytes)) {
                if (pin.Length > 0 && !String.Equals(pin, HospitalCertificate.Fingerprint(candidate), StringComparison.OrdinalIgnoreCase))
                    return new AtelierCertificateTrustResult("pin-mismatch");
                if (DateTime.Now > candidate.NotAfter) return new AtelierCertificateTrustResult("expired");
                if (DateTime.Now < candidate.NotBefore) return new AtelierCertificateTrustResult("not-yet-valid");
                byte[] candidateBytes = candidate.RawData;
                if (!CanAnchorBeforeDeadline(probe, candidateBytes, deadline)) return new AtelierCertificateTrustResult("source-not-issuer");
                PeerProbe verification = Probe(target, deadline, candidateBytes);
                if (!verification.Trusted) return new AtelierCertificateTrustResult("verification-" + verification.Failure);
                return new AtelierCertificateTrustResult("prepared", true, new ConnectionValidator(target, candidateBytes, timeoutSeconds));
            }
        } catch (TimeoutException) {
            return new AtelierCertificateTrustResult("timeout");
        } catch (CryptographicException) {
            return new AtelierCertificateTrustResult("source-invalid");
        } catch (FormatException) {
            return new AtelierCertificateTrustResult("source-invalid");
        }
    }
}
