#!/usr/bin/perl
# TREMPE — petit serveur web local pour macOS (Perl est fourni avec macOS, rien à installer).
# Sert le dossier « jeu » sur http://localhost:PORT/ ; lancé par « Lancer TREMPE (Mac).command ».
use strict;
use warnings;
use IO::Socket::INET;
use POSIX ();

my $port   = shift // 8772;
my $racine = shift // '.';
my %types = (
  html => 'text/html; charset=utf-8', js => 'text/javascript; charset=utf-8', mjs => 'text/javascript; charset=utf-8',
  css => 'text/css; charset=utf-8', json => 'application/json', png => 'image/png', jpg => 'image/jpeg', jpeg => 'image/jpeg',
  webp => 'image/webp', svg => 'image/svg+xml', woff2 => 'font/woff2', hdr => 'application/octet-stream', ktx2 => 'image/ktx2',
  glb => 'model/gltf-binary', gltf => 'model/gltf+json', bin => 'application/octet-stream', wasm => 'application/wasm',
  txt => 'text/plain; charset=utf-8', md => 'text/plain; charset=utf-8',
);

my $serveur = IO::Socket::INET->new(LocalAddr => '127.0.0.1', LocalPort => $port, Listen => 64, ReuseAddr => 1, Proto => 'tcp')
  or die "Le port $port est occupé (une autre fenêtre du jeu est peut-être ouverte) : $!\n";
$SIG{PIPE} = 'IGNORE';
$SIG{CHLD} = 'IGNORE';   # les processus fils se ramassent seuls

sub repondre {
  my ($c, $code, $type, $corps, $tete) = @_;
  print $c "HTTP/1.1 $code\r\nContent-Type: $type\r\nContent-Length: " . length($corps) . "\r\nCache-Control: no-cache\r\nConnection: close\r\n\r\n";
  print $c $corps unless $tete;
}

while (1) {
  my $c = $serveur->accept or next;
  my $pid = fork();
  if (!defined $pid) { close $c; next; }
  if ($pid) { close $c; next; }
  # --- fils : une requête, puis on s'en va
  close $serveur;
  binmode $c;
  local $SIG{ALRM} = sub { POSIX::_exit(0) };   # connexion ouverte mais muette (préconnexion du navigateur)
  alarm 20;
  my $ligne = <$c>;
  if (defined $ligne) {
    while (my $h = <$c>) { last if $h =~ /^\r?\n$/; }
    my ($methode, $chemin) = $ligne =~ m{^(\w+)\s+(\S+)};
    $methode //= 'GET'; $chemin //= '/';
    $chemin =~ s/[?#].*//;
    $chemin =~ s/%([0-9A-Fa-f]{2})/chr(hex($1))/ge;
    $chemin = '/index.html' if $chemin eq '/';
    my $fichier = $racine . $chemin;
    if ($chemin =~ /\.\./ || !-f $fichier) {
      repondre($c, '404 Not Found', 'text/plain', '404', $methode eq 'HEAD');
    } elsif (open(my $fh, '<:raw', $fichier)) {
      local $/; my $donnees = <$fh>; close $fh;
      my ($ext) = $fichier =~ /\.([^.\/]+)$/;
      repondre($c, '200 OK', $types{lc($ext // '')} // 'application/octet-stream', $donnees, $methode eq 'HEAD');
    } else {
      repondre($c, '500 Internal Server Error', 'text/plain', '500', $methode eq 'HEAD');
    }
  }
  close $c;
  POSIX::_exit(0);
}
