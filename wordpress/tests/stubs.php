<?php
/**
 * Stand-ins for the WordPress functions the plugin calls. Not WordPress: just enough to test the plugin's own logic.
 */

define( 'ABSPATH', __DIR__ . '/' );

final class WP_Die extends RuntimeException {}

$GLOBALS['wp_test'] = array();

function wp_test_reset(): void {
	$GLOBALS['wp_test'] = array(
		'options'     => array(),
		'hooks'       => array(),
		'errors'      => array(),
		'scripts'     => array(),
		'inline'      => array(),
		'enqueued'    => array(),
		'is_admin'    => false,
		'can'         => array(),
		'settings'    => array(),
		'pages'       => array(),
		'user_can'    => array(),
		'post'        => null,
		'wc'          => array(),
		'multisite'   => false,
		'sites'       => array(),
		'blog'        => 1,
		'site_options' => array(),
	);
}
wp_test_reset();

function add_action( $hook, $cb, $priority = 10, $args = 1 ) {
	$GLOBALS['wp_test']['hooks'][] = array( 'action', $hook, $cb, $priority, $args );
	return true;
}
function add_filter( $hook, $cb, $priority = 10, $args = 1 ) {
	$GLOBALS['wp_test']['hooks'][] = array( 'filter', $hook, $cb, $priority, $args );
	return true;
}
function plugin_basename( $file ) {
	return 'webmcp-kit/' . basename( $file );
}
function plugins_url( $path = '', $plugin = '' ) {
	return 'https://example.com/wp-content/plugins/webmcp-kit/' . ltrim( $path, '/' );
}
function admin_url( $path = '' ) {
	return 'https://example.com/wp-admin/' . ltrim( $path, '/' );
}
function get_option( $name, $default = false ) {
	return array_key_exists( $name, $GLOBALS['wp_test']['options'] ) ? $GLOBALS['wp_test']['options'][ $name ] : $default;
}
function update_option( $name, $value ) {
	$GLOBALS['wp_test']['options'][ $name ] = $value;
	return true;
}
function delete_option( $name ) {
	unset( $GLOBALS['wp_test']['options'][ $name ] );
	return true;
}
function is_admin() {
	return $GLOBALS['wp_test']['is_admin'];
}
function current_user_can( $cap ) {
	return in_array( $cap, $GLOBALS['wp_test']['can'], true );
}
function wp_die( $message = '', $title = '', $args = array() ) {
	throw new WP_Die( (string) $message );
}
function __( $text, $domain = 'default' ) {
	return $text;
}
function esc_html__( $text, $domain = 'default' ) {
	return esc_html( $text );
}
function esc_attr__( $text, $domain = 'default' ) {
	return esc_attr( $text );
}
function esc_html( $text ) {
	return htmlspecialchars( (string) $text, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8' );
}
function esc_attr( $text ) {
	return htmlspecialchars( (string) $text, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8' );
}
function esc_url( $url ) {
	$url = (string) $url;
	return preg_match( '#^https?://#i', $url ) ? htmlspecialchars( $url, ENT_QUOTES, 'UTF-8' ) : '';
}
/** Close to WordPress: strips tags, removes line breaks, tabs and extra spaces, drops invalid UTF-8. */
function sanitize_text_field( $str ) {
	$str = (string) $str;
	if ( ! mb_check_encoding( $str, 'UTF-8' ) ) {
		return '';
	}
	$str = strip_tags( $str );
	$str = preg_replace( '/[\r\n\t ]+/', ' ', $str );
	return trim( $str );
}
function wp_json_encode( $data, $flags = 0, $depth = 512 ) {
	return json_encode( $data, $flags, $depth );
}
function add_settings_error( $setting, $code, $message, $type = 'error' ) {
	$GLOBALS['wp_test']['errors'][] = array( $setting, $code, $message );
}
function settings_errors( $setting = '' ) {
}
function register_setting( $group, $name, $args = array() ) {
	$GLOBALS['wp_test']['settings'][ $name ] = array( $group, $args );
}
function add_options_page( $page_title, $menu_title, $cap, $slug, $cb ) {
	$GLOBALS['wp_test']['pages'][] = array( $page_title, $cap, $slug, $cb );
	return 'settings_page_' . $slug;
}
function settings_fields( $group ) {
	echo '<input type="hidden" name="option_page" value="' . esc_attr( $group ) . '"><input type="hidden" name="_wpnonce" value="test-nonce">';
}
function submit_button() {
	echo '<button type="submit">Save Changes</button>';
}
function checked( $checked, $current = true, $echo = true ) {
	$out = ( (string) $checked === (string) $current ) ? ' checked="checked"' : '';
	if ( $echo ) {
		echo $out; // phpcs:ignore
	}
	return $out;
}
function selected( $selected, $current = true, $echo = true ) {
	$out = ( (string) $selected === (string) $current ) ? ' selected="selected"' : '';
	if ( $echo ) {
		echo $out; // phpcs:ignore
	}
	return $out;
}
function wp_register_script( $handle, $src, $deps = array(), $ver = false, $args = array() ) {
	$GLOBALS['wp_test']['scripts'][ $handle ] = compact( 'src', 'deps', 'ver', 'args' );
	return true;
}
function wp_add_inline_script( $handle, $data, $position = 'after' ) {
	$GLOBALS['wp_test']['inline'][] = array( $handle, $data, $position );
	return true;
}
function wp_enqueue_script( $handle ) {
	$GLOBALS['wp_test']['enqueued'][] = $handle;
}
function wp_slash( $value ) {
	return addslashes( (string) $value );
}
function wp_unslash( $value ) {
	return stripslashes( (string) $value );
}
function wp_parse_url( $url, $component = -1 ) {
	return parse_url( $url, $component );
}
function home_url( $path = '' ) {
	return 'https://example.com/' . ltrim( $path, '/' );
}
function get_post() {
	return $GLOBALS['wp_test']['post'];
}
function user_can( $user_id, $cap ) {
	return in_array( $cap, $GLOBALS['wp_test']['user_can'][ $user_id ] ?? array(), true );
}
function is_cart() {
	return in_array( 'cart', $GLOBALS['wp_test']['wc'], true );
}
function is_checkout() {
	return in_array( 'checkout', $GLOBALS['wp_test']['wc'], true );
}
function is_account_page() {
	return in_array( 'account', $GLOBALS['wp_test']['wc'], true );
}
function is_multisite() {
	return $GLOBALS['wp_test']['multisite'];
}
function get_sites( $args = array() ) {
	return array_keys( $GLOBALS['wp_test']['sites'] );
}
function switch_to_blog( $id ) {
	$GLOBALS['wp_test']['sites'][ $GLOBALS['wp_test']['blog'] ] = $GLOBALS['wp_test']['options'];
	$GLOBALS['wp_test']['blog']    = $id;
	$GLOBALS['wp_test']['options'] = $GLOBALS['wp_test']['sites'][ $id ];
	return true;
}
function restore_current_blog() {
	return switch_to_blog( 1 );
}