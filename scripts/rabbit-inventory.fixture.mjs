// Derived from the 4.4.2 generic UNIX archive. Keep the fixture independent
// of the implementation, container engine, network and local audit directory.
import { createHash } from "node:crypto";

const apps = `amqp10_client 4.4.2 fc1626204027c928fd2813b897684ee74d246db6dc164fa8b0cea5eaba29ac44
amqp10_common 4.4.2 aab9ad01d891b3dc11c54c7a57c20a25a5d20b1fbcbd052d93bd22af1205fd46
amqp_client 4.4.2 5702afbf875a1aff2e7cc1fddd746e8b83c04c24a62cfaf664c79584d94b4d5a
aten 0.6.0 dba055bd1560b59a2512cacf6351ae68bbd29906713712c99fc5c06af4efc558
base64url 1.0.1 e5c3d9738f5fa020754a237f7f6996d9b36c606bafe262918b5f6a368343bb8f
cowboy 2.22.0 851f2b4a282e893048d17494f06577297e4695f8b5f33ab9b164ce801a4fe3ed
cowlib 2.23.0 5148bcd99550f32ea4409b71211c9ab41b33a4f17d4e0da52a27e7c281807199
credentials_obfuscation 3.5.0 c92043482a798810739b0bf382232f82f23d4cd1edb54467df7d285d4dfcef30
csv 3.2.2 bc423c44e5b9fef68a2610ceef85060803a83ef8489357179c8376719abe04f7
cuttlefish 3.10.0 57e7793ea71505d293c01b18b9bfb1ef07c17c12021b80c96b58f56a3ece0852
ddskerl 0.4.2 92fc07f37e2f391635c73a55fc535b0c11cf2c12b8ddf1ae107520b5cb1bc0fe
eetcd 0.5.0 a233f19097e4f5503a6abc9b24902907b84b760384cbd233041f7facc3c306c9
enough 0.1.0 0740c1637b4defe75fb6e642d642bebf44f428bae6cae4ba1f6f3356982eba17
gen_batch_server 0.10.0 ab7280d5dae719d382f314a520d74c3e9f0a82882ce0054a674fc277b53a72c5
getopt 1.0.3 30d5c7abf3137e61a4cbc3802a99a025a06c5dbafee3febfe779d5650eb40b4e
gun 2.9.0 43bb6aac844dbab825fa22f8fa6d93657a1acfdd4aa4cb99901d1eb8699cd3fb
horus 0.5.1 da9127698329052f5e4581fe43b17347b92bb19f0fd1c03440692ccb3486f399
jose 1.11.13 72e2df812c2096ae560f40f61e9314ef9deef01bfabefb1b79e43e22c1d3dc98
khepri 0.19.4 fa9d0299726a19e3259f6efe43dbd391bf00af2d5d981454eaa346fa69c1d648
khepri_mnesia_migration 0.8.1 1a8c09a54f2a00e7af56fda167d44bce93a973d3911f9eb094b2f4660abc8630
oauth2_client 4.4.2 6f3531c0a32dc266cb2fef70f9fcfb67b6f402d19ab8e964cfee7e88303dda81
observer_cli 1.8.2 f7f90439e40e18c22b4e575e4b7512b51b2fd4b0ef53433a5c4e988e898b6b6c
osiris 1.13.0 7d546e1e4c97ebb5f7da982e61ab3f25d2a590f185a1201e1cb8c25fdac13b4d
prometheus 6.1.1 3b341c76e2e77dd6a525bdcca2a85c17ffeb735a6bb0a333dce4122e6f2c8783
ra 3.2.0 ed4572e2e830df36ee1da0f72eb4c7b6bb54dc83c11f235adcd67c19e212c752
rabbit 4.4.2 df877cdb52e05908f26fdfb4d1e6a5d3863c97ec99909b817affda3a0a84bb8f
rabbit_common 4.4.2 c170a1211690b7f6703b478be29ec7379f1819719e6c380bedb6a1eb5652b76d
rabbitmq_amqp1_0 4.4.2 f79c0d55ba337b54ddd8d8cdcaab69fc839a891c755ab9b71b0e6d19db17b43c
rabbitmq_amqp_client 4.4.2 7011e161b5de0eeb118ba2ca3690282f97ff00968b3edc742846be8cf80b99d3
rabbitmq_auth_backend_cache 4.4.2 f41609adab5d53074dcc3e62a838ebcd7564ff4b94fe1fcaf984e93b308d2ca9
rabbitmq_auth_backend_http 4.4.2 f5760f5495ac14df9bd67e86d4e68c6a4c613784ad937bfb760060c7ec4fe698
rabbitmq_auth_backend_internal_loopback 4.4.2 aac4739ace5ad3552dc6ff8536cb4f2428646d98561824bca63efd7c7179d4ac
rabbitmq_auth_backend_ldap 4.4.2 ba74be40cee55ed5000852bb9ffd971df29bd48ce3d3fabfc065ab35a34bebcc
rabbitmq_auth_backend_oauth2 4.4.2 ec69c3dca9c82c8c945aeed8084cdddd2f0c75e1607d55c74bbb2c78c5300737
rabbitmq_auth_mechanism_ssl 4.4.2 cfadd4fe794b02b7b34a180d863051763535b19434b3226a0386d7a264df0c12
rabbitmq_aws 4.4.2 2da371262747be5027ba13059ba4a31feead8b726330437afc88cdd9d47cba02
rabbitmq_consistent_hash_exchange 4.4.2 22c37b3fa5e29111d12ba1ab54545b95a1756aa4f725871f3160a39d8a3addd7
rabbitmq_event_exchange 4.4.2 24792503dae7b3e4c5d9c68d91fd13012011905f2e45eca10f6f2cea428a43a2
rabbitmq_exchange_federation 4.4.2 55befe551800a85c99916c3420236c77e116bbffa4604b11071d750e967c6a59
rabbitmq_federation 4.4.2 dadd6ed437b5b10ad5afd0e6933320c4d1240a8f43195271449bc005ce933920
rabbitmq_federation_common 4.4.2 c9f68dd6020de723851f22b0d2753df23eeb00fb67f4f2e15322657fa7a7e580
rabbitmq_federation_management 4.4.2 4d6f99d1cf96b5f7fce1be0ca14a7205f0cfa08bf148cd9f3963a924fc912588
rabbitmq_federation_prometheus 4.4.2 9b977759893255023c435eb6ccd717dc5d3ccd9a6f99800e61ff9df0d79a1094
rabbitmq_jms_topic_exchange 4.4.2 cea26f419397b47fa3797dfce4d6074502efb49700e27d8eea57a203cdbcb562
rabbitmq_management 4.4.2 872afbb43bd617442487b6d8d22014744a62b9711f1d5c6cc8d8d16ed4b8bc34
rabbitmq_management_agent 4.4.2 bba6d01616be540c93525aaa670d555712853ac875e68d7d9d15c2fdefc69a19
rabbitmq_mqtt 4.4.2 a0cb01362f02404b114ec3ccce3f9f2eadbaf742a445114eb7969bc3e9438a8d
rabbitmq_peer_discovery_aws 4.4.2 5da5f834e1e25865c5a932f438d996b52f770f7d3319740ecfd375137b1792c3
rabbitmq_peer_discovery_common 4.4.2 f656300895acce264ed738e549f7c51f611f922a77ab4c9138431a585a2bf6c0
rabbitmq_peer_discovery_consul 4.4.2 25f8248eb01da112968f3f54def0aca72d2f347c1076ac6c8c70ace366fa3905
rabbitmq_peer_discovery_etcd 4.4.2 01ee7ec3538870dbd7c084763e4d9f35292ef7a7bff29cd94ded9401b5ef19f8
rabbitmq_peer_discovery_k8s 4.4.2 835a691e52a4e64ff5a1301af2a3e3776828b7d7a80ee5e38e0ebfcacdfacef7
rabbitmq_prelaunch 4.4.2 b150a229199addd56970dd6be1ffd4c78a210d90852c81a74643dacf76447e06
rabbitmq_prometheus 4.4.2 81a677140e254f382a1259402f421d86c76556e47d74105ccdbe036c63f2eafb
rabbitmq_queue_federation 4.4.2 11d838976bbe51f69167fe62d83b6a8df20303d6d42154720cab4ef6a8809c1b
rabbitmq_random_exchange 4.4.2 32f820cf9f6c0bd1b98a7c9a2eea03f6ac823cace53f60703b96ed924df39103
rabbitmq_recent_history_exchange 4.4.2 0491c19e82b7a2a3fda7c1ff981131decd0348ec5906127768150e10587ea982
rabbitmq_sharding 4.4.2 1af32eae5a60e3d837df93660b0f8e03bc2fc384c70521f2caf0e8458b24239a
rabbitmq_shovel 4.4.2 00fa708dcac77595f7731113223873200afb8ca388921400fa39dc29108b27b2
rabbitmq_shovel_management 4.4.2 a454b5f3351c1f6777cccb9bb4dd56c98f248c9090030b97df258d6a5dbe387c
rabbitmq_shovel_prometheus 4.4.2 dbc4430bf490d601841b2d559f56836090fbb507ddd71cc73a25d1bde2e068ee
rabbitmq_stomp 4.4.2 5e51a5331392b6ddaa554f4a72340cad27f3a6b6819db28d0f973cd97c4a1b94
rabbitmq_stream 4.4.2 e32d71da4afa9803998312808249d547153dbf9f8a081320515452309d503ee7
rabbitmq_stream_common 4.4.2 de0eb33c1efb2cc57cbf3df440e90b4715b7a59b0ccdd73387b878216116d2ec
rabbitmq_stream_management 4.4.2 54291af107e6616fba68e38f96dda628f39de1f197204969ee5738236b12cea6
rabbitmq_top 4.4.2 88841e02f9bf163068aa7c2bef15c6d1c553ac1c6651fd95fb1af1f67de50350
rabbitmq_tracing 4.4.2 7ba7f0a316033de2b43e2546511b61854493e7ed234e862233270df57322130e
rabbitmq_trust_store 4.4.2 a4b3026ed37015f5dbece82e821059bc37caab310c53be2e17aa195952f624a5
rabbitmq_web_dispatch 4.4.2 07b7c8d4875dc2a273da589c21f33f293ae0e81faee07cf05c2dbf3d19a9fae0
rabbitmq_web_mqtt 4.4.2 ba2f870573f3055a9585975682eb2d1b82b63269f24d263491b9d9c10fc60e6a
rabbitmq_web_mqtt_examples 4.4.2 f6f22463266989d236ca2f41ae6c2f5887e541c1a8ea8d96259776f675f31168
rabbitmq_web_stomp 4.4.2 7f789d6c851e6e1b893f6c3b7e67047593e3111fd40079cd630678efd20fc74a
rabbitmq_web_stomp_examples 4.4.2 f093dbeb4bc170a84e534064845ef8d44a6a5a17cce70831a4c8c69bb79f0809
ranch 2.5.0 0881921ebc143f52ccdae3fd15adf8f4bf7aaa3ac8b6a23d169d29a03ccb38fe
recon 2.5.6 fab6f00e0620682b33b2c9dcbe476a09398981b6782d93379ac08ec35136266b
redbug 2.1.0 efc98169de39e48f9f6fa8002a79120d50a85de2a1478deea181309f97c2cdd2
seshat 1.0.1 af865082a1352a513c506633242790e87d3cf89e5d089638e427a8c29ca7d2d4
stdout_formatter 0.2.4 12d111c9f698782c98af6f228774b283a48e52c8344e57abd0ea712ebcf5a4f2
syslog 4.0.0 0d740b117b0010e36dc392209ebf4cbe6aa31cb679e738ffc2547dca2a90b9f5
sysmon_handler 1.3.0 e99fb687ea312e8ec96543b0208f0a92baf9124e3728e3205ebd00c0f9df1925
systemd 0.6.1 1a13dada30da00d830f9cfaf68a69494161e8482b87b11486db2c83d951b2c6b`;

export function rabbitFixture() {
  const sums = {
    "LICENSE-MPL-2.0":
      "1f256ecad192880510e84ad60474eab7589218784b9a50bc7ceee34c2b91f1d5",
    "sbin/rabbitmq-server":
      "7539f0250dfc228d9b112d3666ce72575c391f0a465adc9a57bbe8dadcfe525a",
    "plugins/rabbit-4.4.2/ebin/rabbit.beam":
      "5c8fb3fe2a65d99587e45168fc3412b0d2ed4f7e13e16d2f5594f1243d9c31e7",
  };
  const manifest = apps
    .split("\n")
    .map((line) => {
      const [name, version, sum] = line.split(" ");
      const path = "plugins/" + name + "-" + version + "/ebin/" + name + ".app";
      sums[path] = sum;
      return [name, version, path, sum].join("\t") + "\n";
    })
    .join("");
  const content = {
    "applications.tsv": manifest,
    "archive.sha256":
      "0760d7f6e6701efce0cd2dd54a74eb17676b82934247b46cf674137c98d99280  rabbitmq-server-generic-unix-4.4.2.tar.xz\n",
  };
  for (const [path, text] of Object.entries(content))
    sums[path] = createHash("sha256").update(text).digest("hex");
  return {
    files: Object.entries(sums).map(([path, checksumValue], i) => ({
      fileName: "opt/rabbitmq/" + path,
      SPDXID: "SPDXRef-File-Rabbit-" + i,
      checksums: [{ algorithm: "SHA256", checksumValue }],
    })),
    readInside: (path) => content[path.replace(/^\/opt\/rabbitmq\//, "")],
  };
}
